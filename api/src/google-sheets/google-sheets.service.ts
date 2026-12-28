import { HttpService } from '@nestjs/axios';
import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { google } from 'googleapis';
import type { Auth } from 'googleapis';
import { join } from 'path';
import { firstValueFrom } from 'rxjs';
import { HeaderMapping, SheetConfig } from './interfaces';

@Injectable()
export class GoogleSheetsService {
  private readonly logger = new Logger(GoogleSheetsService.name);
  private readonly auth: Auth.GoogleAuth;

  constructor(
    private readonly httpService: HttpService,
    private readonly config: ConfigService,
  ) {
    const keyFile = this.config.get<string>(
      'GOOGLE_CREDENTIALS_FILE',
      'google-credentials.json',
    );

    this.auth = new google.auth.GoogleAuth({
      keyFile: join(process.cwd(), keyFile),
      scopes: [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive.readonly',
      ],
    });
  }

  async queryData<T = Record<string, unknown>>(
    config: SheetConfig,
    queryBuilder: (cols: HeaderMapping) => string,
  ): Promise<T[]> {
    try {
      const headers = await this.getColumnsMapping(config);
      const query = queryBuilder(headers);
      const token = await this.getAuthToken();
      const headersRowIndex = config.headersRowIndex ?? 1;

      const url = `https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/gviz/tq`;
      const { data } = await firstValueFrom(
        this.httpService.get<string>(url, {
          headers: { Authorization: `Bearer ${token}` },
          params: {
            sheet: config.sheetName,
            tq: query,
            headers: headersRowIndex,
          },
        }),
      );

      return this.parseGvizResponse<T>(data);
    } catch (error) {
      this.logger.error('Google Sheets query failed', error as Error);
      throw new InternalServerErrorException(
        'Failed to load data from Google Sheets',
      );
    }
  }

  private async getColumnsMapping(config: SheetConfig): Promise<HeaderMapping> {
    const token = await this.getAuthToken();
    const headersRowIndex = config.headersRowIndex ?? 1;

    const url = `https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/gviz/tq`;
    const { data } = await firstValueFrom(
      this.httpService.get<string>(url, {
        headers: { Authorization: `Bearer ${token}` },
        params: {
          sheet: config.sheetName,
          tq: 'select * limit 1',
          headers: headersRowIndex,
        },
      }),
    );

    const parsed = this.parseGvizResponse<Record<string, unknown>>(data);
    const first = parsed[0] ?? {};
    const keys = Object.keys(first);

    const mapping: HeaderMapping = {};
    for (let i = 0; i < keys.length; i += 1) {
      mapping[keys[i]] = this.numberToColumn(i + 1);
    }

    return mapping;
  }

  private async getAuthToken(): Promise<string> {
    const client = await this.auth.getClient();
    const token = await client.getAccessToken();
    if (!token.token) {
      throw new InternalServerErrorException('Google auth token is empty');
    }

    return token.token;
  }

  private parseGvizResponse<T>(payload: string): T[] {
    const start = payload.indexOf('{');
    const end = payload.lastIndexOf('}');

    if (start === -1 || end === -1 || end <= start) {
      return [];
    }

    const json = JSON.parse(payload.slice(start, end + 1)) as {
      table?: {
        cols?: Array<{ label?: string }>;
        rows?: Array<{ c?: Array<{ v?: unknown }> }>;
      };
    };

    const cols = json.table?.cols ?? [];
    const rows = json.table?.rows ?? [];

    return rows.map((row) => {
      const item: Record<string, unknown> = {};
      const cells = row.c ?? [];

      for (let i = 0; i < cols.length; i += 1) {
        const key = cols[i]?.label || this.numberToColumn(i + 1);
        item[key] = cells[i]?.v ?? null;
      }

      return item as T;
    });
  }

  private numberToColumn(index: number): string {
    let n = index;
    let label = '';

    while (n > 0) {
      const rem = (n - 1) % 26;
      label = String.fromCharCode(65 + rem) + label;
      n = Math.floor((n - 1) / 26);
    }

    return label;
  }

  private getSheetsClient() {
    return google.sheets({ version: 'v4', auth: this.auth });
  }

  async getHeaders(
    spreadsheetId: string,
    sheetName: string,
  ): Promise<string[]> {
    const sheets = this.getSheetsClient();
    try {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${sheetName}!1:1`,
      });
      const rows = response.data.values;
      if (!rows || rows.length === 0) {
        return [];
      }
      return rows[0].map((h) => String(h).trim().toLowerCase());
    } catch (error) {
      this.logger.error(
        `Failed to get headers for sheet ${sheetName}`,
        error as Error,
      );
      throw error;
    }
  }

  async findRowIndexById(
    spreadsheetId: string,
    sheetName: string,
    id: string,
  ): Promise<number | null> {
    const headers = await this.getHeaders(spreadsheetId, sheetName);
    const idColIndex = headers.indexOf('id');
    if (idColIndex === -1) {
      this.logger.warn(`Column "id" not found in sheet ${sheetName}`);
      return null;
    }
    const colLetter = this.numberToColumn(idColIndex + 1);
    const sheets = this.getSheetsClient();
    try {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${sheetName}!${colLetter}:${colLetter}`,
      });
      const values = response.data.values;
      if (!values) return null;
      for (let i = 1; i < values.length; i++) {
        if (values[i] && String(values[i][0]).trim() === String(id).trim()) {
          return i + 1; // 1-based row index in Sheets
        }
      }
      return null;
    } catch (error) {
      this.logger.error(
        `Failed to find row index by ID ${id} in sheet ${sheetName}`,
        error as Error,
      );
      return null;
    }
  }

  async updateRow(
    spreadsheetId: string,
    sheetName: string,
    rowNumber: number,
    data: Record<string, unknown>,
  ): Promise<void> {
    const headers = await this.getHeaders(spreadsheetId, sheetName);
    const lowercaseData: Record<string, unknown> = {};
    for (const key of Object.keys(data)) {
      lowercaseData[key.toLowerCase()] = data[key];
    }

    const values = headers.map((header) => {
      const val = lowercaseData[header];
      return this.stringifyValue(val);
    });

    const maxColLetter = this.numberToColumn(headers.length);
    const sheets = this.getSheetsClient();
    try {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${sheetName}!A${rowNumber}:${maxColLetter}${rowNumber}`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [values],
        },
      });
      this.logger.log(
        `Successfully updated row ${rowNumber} in sheet ${sheetName}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to update row ${rowNumber} in sheet ${sheetName}`,
        error as Error,
      );
      throw error;
    }
  }

  async appendRow(
    spreadsheetId: string,
    sheetName: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    const headers = await this.getHeaders(spreadsheetId, sheetName);
    const lowercaseData: Record<string, unknown> = {};
    for (const key of Object.keys(data)) {
      lowercaseData[key.toLowerCase()] = data[key];
    }

    const values = headers.map((header) => {
      const val = lowercaseData[header];
      return this.stringifyValue(val);
    });

    const sheets = this.getSheetsClient();
    try {
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${sheetName}!A:A`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [values],
        },
      });
      this.logger.log(`Successfully appended row to sheet ${sheetName}`);
    } catch (error) {
      this.logger.error(
        `Failed to append row to sheet ${sheetName}`,
        error as Error,
      );
      throw error;
    }
  }

  /**
   * Appends records under the sheet's own header row (columns are matched by name, case-insensitive;
   * columns without a value stay empty). Numbers stay numbers, so the sheet's locale does not matter.
   * One read of the headers and one append.
   */
  async appendByHeaders(
    spreadsheetId: string,
    sheetName: string,
    records: Array<Record<string, string | number | null>>,
  ): Promise<void> {
    if (records.length === 0) return;
    const tab = `'${sheetName.replace(/'/g, "''")}'`;
    const sheets = this.getSheetsClient();
    const head = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${tab}!1:1`,
    });
    const headers = (head.data.values?.[0] ?? []).map((h) =>
      String(h).trim().toLowerCase(),
    );
    if (!headers.length)
      throw new Error(`Sheet "${sheetName}" has no header row`);
    const unknown = Object.keys(records[0]).filter(
      (k) => !headers.includes(k.toLowerCase()),
    );
    if (unknown.length)
      throw new Error(
        `Sheet "${sheetName}" has no column: ${unknown.join(', ')}`,
      );

    const values = records.map((r) => {
      const byName = new Map(
        Object.entries(r).map(([k, v]) => [k.toLowerCase(), v]),
      );
      return headers.map((h) => byName.get(h) ?? '');
    });
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `${tab}!A:A`,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values },
    });
  }

  /**
   * Writes many records in one go: rows whose "id" is already in the sheet are updated with a single
   * batch request, the rest are appended with a single append. Three or four API calls in total,
   * instead of several per record.
   */
  async upsertRows(
    spreadsheetId: string,
    sheetName: string,
    records: Record<string, unknown>[],
  ): Promise<void> {
    if (records.length === 0) return;
    const headers = await this.getHeaders(spreadsheetId, sheetName);
    const toValues = (data: Record<string, unknown>) => {
      const lower: Record<string, unknown> = {};
      for (const key of Object.keys(data)) lower[key.toLowerCase()] = data[key];
      return headers.map((header) => this.stringifyValue(lower[header]));
    };

    const sheets = this.getSheetsClient();
    const idCol = headers.indexOf('id');
    const rowById = new Map<string, number>();
    if (idCol !== -1) {
      const col = this.numberToColumn(idCol + 1);
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${sheetName}!${col}:${col}`,
      });
      (response.data.values ?? []).forEach((row, i) => {
        if (i > 0 && row?.[0]) rowById.set(String(row[0]).trim(), i + 1);
      });
    }

    const lastCol = this.numberToColumn(headers.length);
    const updates: { range: string; values: string[][] }[] = [];
    const appends: string[][] = [];
    for (const record of records) {
      const rowNumber = rowById.get(String(record.id ?? '').trim());
      if (rowNumber)
        updates.push({
          range: `${sheetName}!A${rowNumber}:${lastCol}${rowNumber}`,
          values: [toValues(record)],
        });
      else appends.push(toValues(record));
    }

    if (updates.length) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: { valueInputOption: 'USER_ENTERED', data: updates },
      });
    }
    if (appends.length) {
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${sheetName}!A:A`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: appends },
      });
    }
    this.logger.log(
      `Sheet ${sheetName}: ${updates.length} updated, ${appends.length} appended in one batch`,
    );
  }

  /**
   * Sets one column (e.g. deletedAt) in the rows with these ids, leaving the rest of the row as it is.
   * Ids not in the sheet are skipped.
   */
  async setColumnByIds(
    spreadsheetId: string,
    sheetName: string,
    ids: string[],
    column: string,
    value: unknown,
  ): Promise<number> {
    if (!ids.length) return 0;
    const headers = await this.getHeaders(spreadsheetId, sheetName);
    const idCol = headers.indexOf('id');
    const targetCol = headers.indexOf(column.toLowerCase());
    if (idCol === -1 || targetCol === -1) return 0;
    const sheets = this.getSheetsClient();
    const col = this.numberToColumn(idCol + 1);
    const target = this.numberToColumn(targetCol + 1);
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${sheetName}!${col}:${col}`,
    });
    const wanted = new Set(ids.map((id) => String(id).trim()));
    const data: { range: string; values: string[][] }[] = [];
    (response.data.values ?? []).forEach((row, i) => {
      if (i > 0 && row?.[0] && wanted.has(String(row[0]).trim())) {
        data.push({
          range: `${sheetName}!${target}${i + 1}`,
          values: [[this.stringifyValue(value)]],
        });
      }
    });
    if (data.length) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: { valueInputOption: 'USER_ENTERED', data },
      });
    }
    return data.length;
  }

  /** Sheets already checked by ensureSheet in this process */
  private readonly ensured = new Set<string>();

  /**
   * Makes sure the tab exists and has the given columns in its first row:
   * creates a missing tab, writes headers into an empty one, adds missing columns at the end.
   * Columns already there (and their order) are left alone.
   */
  async ensureSheet(
    spreadsheetId: string,
    sheetName: string,
    columns: string[],
  ): Promise<void> {
    const key = `${spreadsheetId}:${sheetName}`;
    if (this.ensured.has(key)) return;
    const sheets = this.getSheetsClient();

    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'sheets.properties(sheetId,title,gridProperties.columnCount)',
    });
    const tab = (meta.data.sheets ?? []).find(
      (s) => s.properties?.title === sheetName,
    )?.properties;
    const exists = !!tab;
    if (!exists) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: sheetName,
                  gridProperties: { frozenRowCount: 1 },
                },
              },
            },
          ],
        },
      });
      this.logger.log(`Created sheet ${sheetName}`);
    }

    const current = exists
      ? await this.getHeaders(spreadsheetId, sheetName)
      : [];
    const missing = columns.filter((c) => !current.includes(c.toLowerCase()));
    if (missing.length) {
      // A tab has a fixed number of columns (a new one: 26, a hand-made one: as many as were left): widen it first
      const needed = current.length + missing.length;
      const have = tab?.gridProperties?.columnCount ?? 26;
      if (needed > have) {
        let sheetId = tab?.sheetId;
        if (sheetId === undefined || sheetId === null) {
          const fresh = await sheets.spreadsheets.get({
            spreadsheetId,
            fields: 'sheets.properties(sheetId,title)',
          });
          sheetId = fresh.data.sheets?.find(
            (s) => s.properties?.title === sheetName,
          )?.properties?.sheetId;
        }
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [
              {
                appendDimension: {
                  sheetId,
                  dimension: 'COLUMNS',
                  length: needed - have,
                },
              },
            ],
          },
        });
      }
      const from = this.numberToColumn(current.length + 1);
      const to = this.numberToColumn(current.length + missing.length);
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${sheetName}!${from}1:${to}1`,
        valueInputOption: 'RAW',
        requestBody: { values: [missing] },
      });
      this.logger.log(
        `Sheet ${sheetName}: added columns ${missing.join(', ')}`,
      );
    }
    this.ensured.add(key);
  }

  private stringifyValue(val: unknown): string {
    if (val === null || val === undefined) {
      return '';
    }
    if (typeof val === 'object') {
      if (val instanceof Date) {
        return val.toISOString();
      }
      return JSON.stringify(val);
    }
    return String(val);
  }
}
