import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleSheetsService } from './google-sheets.service';

/** Columns of the errors sheet (SYNC_ERRORS_SHEET_NAME), in this order */
const COLUMNS = [
  // The tab's own headers first (made by hand), then the extra ones
  'timestamp',
  'action',
  'error_message',
  'payload',
  'sheet',
  'recordId',
  'projectName',
  'id',
];
/** A Google Sheets cell holds at most 50 000 characters */
const MAX_CELL = 45_000;

/**
 * One place for a failed write to Google Sheets: the record in ERP is already saved,
 * the failure goes to the database (google_sheets_sync_errors), to the errors sheet and by e-mail.
 * Nothing here throws: reporting must never break the user's action.
 */
@Injectable()
export class SyncErrorsService {
  private readonly logger = new Logger(SyncErrorsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sheets: GoogleSheetsService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  async report(
    sheetName: string,
    action: string,
    error: unknown,
    payload: unknown,
  ) {
    const message = error instanceof Error ? error.message : String(error);
    const json = safeJson(payload);
    this.logger.error(`Sheet "${sheetName}" ${action} failed: ${message}`);

    const row = await this.prisma.google_sheets_sync_errors
      .create({
        data: {
          table_name: sheetName,
          action,
          error_message: message,
          payload: json,
        },
      })
      .catch((e: unknown) => {
        this.logger.error(
          `Could not store the sync error: ${(e as Error)?.message}`,
        );
        return null;
      });

    await Promise.all([
      this.toSheet(row?.id ?? null, sheetName, action, message, payload, json),
      this.toMail(sheetName, action, message, payload),
    ]);
  }

  private async toSheet(
    id: bigint | number | string | null,
    sheetName: string,
    action: string,
    message: string,
    payload: unknown,
    json: string,
  ) {
    const spreadsheetId = this.config.get<string>('PROJECTS_SPREADSHEET_ID');
    const errorsSheet = this.config
      .get<string>('SYNC_ERRORS_SHEET_NAME')
      ?.trim();
    // Not configured, or the errors sheet itself failed: only the database and e-mail
    if (!spreadsheetId || !errorsSheet || errorsSheet === sheetName) return;
    const first: unknown = Array.isArray(payload) ? payload[0] : payload;
    const record = (first && typeof first === 'object' ? first : {}) as Record<
      string,
      unknown
    >;
    try {
      await this.sheets.ensureSheet(spreadsheetId, errorsSheet, COLUMNS);
      await this.sheets.appendRow(spreadsheetId, errorsSheet, {
        id: id === null ? '' : String(id),
        timestamp: warsawTime(new Date()),
        sheet: sheetName,
        action,
        recordId: Array.isArray(payload)
          ? `${payload.length} rekordów`
          : text(record.id),
        projectName: text(record.projectName ?? record.project),
        error_message: message.slice(0, MAX_CELL),
        payload: json.slice(0, MAX_CELL),
      });
    } catch (e) {
      // Usually the same cause as the original error (no access, quota): the database and e-mail still have it
      this.logger.error(
        `Could not write the sync error to sheet "${errorsSheet}": ${(e as Error)?.message}`,
      );
    }
  }

  private async toMail(
    sheetName: string,
    action: string,
    message: string,
    payload: unknown,
  ) {
    await this.mail
      .sendSyncErrorEmail(sheetName, action, message, safeJson(payload, 2))
      .catch(() => undefined);
  }
}

const text = (v: unknown) =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';

function safeJson(value: unknown, indent?: number) {
  try {
    return (
      JSON.stringify(
        value,
        (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v),
        indent,
      ) ?? ''
    );
  } catch {
    return String(value);
  }
}

/** "2026-12-10 14:03:22" in Warsaw time, readable in the sheet */
function warsawTime(date: Date) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}
