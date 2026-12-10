import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleSheetsService } from './google-sheets.service';
import { SyncErrorsService } from './sync-errors.service';

/**
 * Copies of ERP tables in the projects spreadsheet (PROJECTS_SPREADSHEET_ID), one tab each.
 * ERP is the source: a row is found by "id" and rewritten whole; a deleted record keeps its row with "deletedAt" set.
 * Missing tabs and columns are created. Writes run in the background, one at a time per tab,
 * so the user's action never waits for Google; a failure goes to SyncErrorsService.
 */
type SheetKey =
  | 'contractors'
  | 'invoices'
  | 'milestoneInvoices'
  | 'hoursPlan'
  | 'surcharges';

const SHEETS: Record<
  SheetKey,
  { env: string; name: string; columns: string[] }
> = {
  contractors: {
    env: 'CONTRACTORS_SHEET_NAME',
    name: 'kontrahenci',
    columns: [
      'id',
      'name',
      'shortName',
      'nip',
      'street',
      'postalCode',
      'city',
      'country',
      'notes',
      'createdAt',
      'updatedAt',
      'deletedAt',
    ],
  },
  invoices: {
    env: 'INVOICES_SHEET_NAME',
    name: 'faktury',
    columns: [
      'id',
      'projectId',
      'projectName',
      'invoiceNumber',
      'status',
      'issuedDate',
      'paidAt',
      'netValue',
      'milestones',
      'works',
      'link',
      'protocolFile',
      'note',
      'createdBy',
      'createdAt',
      'updatedAt',
      'deletedAt',
    ],
  },
  milestoneInvoices: {
    env: 'MILESTONE_INVOICES_SHEET_NAME',
    name: 'faktury etapow',
    columns: [
      'id',
      'invoiceId',
      'projectId',
      'projectName',
      'milestoneId',
      'milestoneNo',
      'percent',
      'netValue',
      'invoiceNumber',
      'status',
      'issuedDate',
      'paidAt',
      'link',
      'note',
      'deletedAt',
    ],
  },
  hoursPlan: {
    env: 'HOURS_PLAN_SHEET_NAME',
    name: 'plan godzin',
    columns: [
      'id',
      'projectId',
      'projectName',
      'averageHourlyRate',
      'plannedHoursTotal',
      'updatedAt',
    ],
  },
  surcharges: {
    env: 'SURCHARGES_SHEET_NAME',
    name: 'doplaty',
    columns: [
      'id',
      'name',
      'ratePerHour',
      'validFrom',
      'validTo',
      'isActive',
      'createdAt',
      'updatedAt',
      'deletedAt',
    ],
  },
};

type Row = Record<string, unknown>;

const day = (d: Date | null | undefined) =>
  d ? d.toISOString().slice(0, 10) : '';
const num = (v: unknown) => (v === null || v === undefined ? '' : Number(v));
/** "2026-12-10 14:03:22" in Warsaw time */
const time = (d: Date | null | undefined) =>
  d
    ? new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Warsaw',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(d)
    : '';

@Injectable()
export class SheetsSyncService {
  private readonly logger = new Logger(SheetsSyncService.name);
  /** Last write of each tab: the next one waits for it (no duplicate rows from parallel appends) */
  private readonly queues = new Map<SheetKey, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly sheets: GoogleSheetsService,
    private readonly config: ConfigService,
    private readonly errors: SyncErrorsService,
  ) {}

  // --- what services call (all fire-and-forget) ---

  contractor(id: string) {
    this.upsert(
      'contractors',
      'SYNC_CONTRACTOR',
      () => this.contractorRows([id]),
      { id },
    );
  }

  contractorDeleted(id: string) {
    this.markDeleted('contractors', 'DELETE_CONTRACTOR', [id]);
  }

  /** An invoice and its per-milestone rows */
  invoice(id: string) {
    this.upsert(
      'invoices',
      'SYNC_INVOICE',
      () => this.invoiceRows({ id: { in: [id] } }),
      { id },
    );
    this.upsert(
      'milestoneInvoices',
      'SYNC_INVOICE_MILESTONES',
      () => this.milestoneInvoiceRows({ invoice_id: id }),
      { invoiceId: id },
    );
  }

  /** milestoneInvoiceIds: read before the delete (the rows go with the invoice, cascade) */
  invoiceDeleted(id: string, milestoneInvoiceIds: string[]) {
    this.markDeleted('invoices', 'DELETE_INVOICE', [id]);
    this.markDeleted(
      'milestoneInvoices',
      'DELETE_INVOICE_MILESTONES',
      milestoneInvoiceIds,
    );
  }

  /** A per-milestone invoice row created or edited on its own (milestone screen) */
  milestoneInvoice(id: string) {
    this.upsert(
      'milestoneInvoices',
      'SYNC_MILESTONE_INVOICE',
      () => this.milestoneInvoiceRows({ id }),
      { id },
    );
  }

  milestoneInvoiceDeleted(id: string) {
    this.markDeleted('milestoneInvoices', 'DELETE_MILESTONE_INVOICE', [id]);
  }

  hoursPlan(projectId: string) {
    this.upsert(
      'hoursPlan',
      'SYNC_HOURS_PLAN',
      () => this.hoursPlanRows({ project_id: projectId }),
      { projectId },
    );
  }

  surcharge(id: string) {
    this.upsert(
      'surcharges',
      'SYNC_SURCHARGE',
      () => this.surchargeRows({ id }),
      { id },
    );
  }

  surchargeDeleted(id: string) {
    this.markDeleted('surcharges', 'DELETE_SURCHARGE', [id]);
  }

  /** Writes every record of the five tabs (first fill, or after a sync failure); waits for the end */
  async resyncAll() {
    const jobs: Array<[SheetKey, string, () => Promise<Row[]>]> = [
      ['contractors', 'RESYNC_CONTRACTORS', () => this.contractorRows()],
      ['invoices', 'RESYNC_INVOICES', () => this.invoiceRows({})],
      [
        'milestoneInvoices',
        'RESYNC_MILESTONE_INVOICES',
        () => this.milestoneInvoiceRows({}),
      ],
      ['hoursPlan', 'RESYNC_HOURS_PLAN', () => this.hoursPlanRows({})],
      ['surcharges', 'RESYNC_SURCHARGES', () => this.surchargeRows({})],
    ];
    const result: Record<string, number | string> = {};
    for (const [key, action, rows] of jobs) {
      result[this.sheetName(key)] = await this.enqueue(
        key,
        action,
        async () => {
          const list = await rows();
          await this.write(key, list);
          return list.length;
        },
      ).then(
        (n) => n ?? 'błąd',
        () => 'błąd',
      );
    }
    return result;
  }

  // --- rows (ERP → sheet) ---

  private async contractorRows(ids?: string[]): Promise<Row[]> {
    const list = await this.prisma.contractors.findMany({
      where: ids ? { id: { in: ids } } : {},
      orderBy: { name: 'asc' },
    });
    return list.map((c) => ({
      id: c.id,
      name: c.name,
      shortName: c.short_name ?? '',
      nip: c.tax_number ?? '',
      street: c.street ?? '',
      postalCode: c.postal_code ?? '',
      city: c.city ?? '',
      country: c.country ?? '',
      notes: c.notes ?? '',
      createdAt: time(c.created_at),
      updatedAt: time(c.updated_at),
      deletedAt: '',
    }));
  }

  private async invoiceRows(where: { id?: { in: string[] } }): Promise<Row[]> {
    const list = await this.prisma.invoices.findMany({
      where,
      orderBy: { created_at: 'asc' },
      include: {
        projects: { select: { name: true } },
        author: { select: { firstName: true, lastName: true } },
        milestones_invoices: {
          select: {
            net_value: true,
            milestones: { select: { milestone_no: true } },
          },
        },
        invoice_works: {
          select: { project_work_types: { select: { name: true } } },
        },
      },
    });
    return list.map((i) => ({
      id: i.id,
      projectId: i.project_id,
      projectName: i.projects.name,
      invoiceNumber: i.invoice_number ?? '',
      status: i.status,
      issuedDate: day(i.issued_date),
      paidAt: day(i.paid_at),
      netValue:
        Math.round(
          i.milestones_invoices.reduce((s, m) => s + Number(m.net_value), 0) *
            100,
        ) / 100,
      milestones: i.milestones_invoices
        .map((m) => String(m.milestones.milestone_no))
        .sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }))
        .join(', '),
      works: i.invoice_works.map((w) => w.project_work_types.name).join(', '),
      link: i.link ?? '',
      protocolFile: i.protocol_file_name ?? '',
      note: i.note,
      createdBy: i.author ? `${i.author.firstName} ${i.author.lastName}` : '',
      createdAt: time(i.created_at),
      updatedAt: time(i.updated_at),
      deletedAt: '',
    }));
  }

  private async milestoneInvoiceRows(where: {
    id?: string;
    invoice_id?: string;
  }): Promise<Row[]> {
    const list = await this.prisma.milestones_invoices.findMany({
      where,
      include: {
        milestones: {
          select: {
            id: true,
            milestone_no: true,
            project_id: true,
            projects: { select: { name: true } },
          },
        },
      },
    });
    return list.map((m) => ({
      id: m.id,
      invoiceId: m.invoice_id ?? '',
      projectId: m.milestones.project_id,
      projectName: m.milestones.projects.name,
      milestoneId: m.milestone_id,
      milestoneNo: m.milestones.milestone_no,
      percent: num(m.percent),
      netValue: num(m.net_value),
      invoiceNumber: m.invoice_number ?? '',
      status: m.status,
      issuedDate: day(m.issued_date),
      paidAt: day(m.paid_at),
      link: m.link ?? '',
      note: m.note,
      deletedAt: '',
    }));
  }

  private async hoursPlanRows(where: { project_id?: string }): Promise<Row[]> {
    const list = await this.prisma.project_hours_plan.findMany({
      where,
      include: { projects: { select: { name: true } } },
    });
    return list.map((p) => ({
      id: p.id,
      projectId: p.project_id,
      projectName: p.projects.name,
      averageHourlyRate: num(p.average_hourly_rate),
      plannedHoursTotal:
        p.planned_hours_total === null
          ? ''
          : Math.round(Number(p.planned_hours_total) * 100) / 100,
      updatedAt: time(new Date()),
    }));
  }

  private async surchargeRows(where: { id?: string }): Promise<Row[]> {
    const list = await this.prisma.surcharges.findMany({
      where,
      orderBy: [{ name: 'asc' }, { valid_from: 'asc' }],
    });
    return list.map((s) => ({
      id: s.id,
      name: s.name,
      ratePerHour: Number(s.rate_per_hour),
      validFrom: day(s.valid_from),
      validTo: day(s.valid_to),
      isActive: s.is_active ? 'TAK' : 'NIE',
      createdAt: time(s.created_at),
      updatedAt: time(s.updated_at),
      deletedAt: '',
    }));
  }

  // --- writing ---

  private sheetName(key: SheetKey) {
    return this.config.get<string>(SHEETS[key].env)?.trim() || SHEETS[key].name;
  }

  private upsert(
    key: SheetKey,
    action: string,
    rows: () => Promise<Row[]>,
    payload?: unknown,
  ) {
    void this.enqueue(
      key,
      action,
      async () => this.write(key, await rows()),
      payload,
    ).catch(() => undefined);
  }

  private markDeleted(key: SheetKey, action: string, ids: string[]) {
    if (!ids.length) return;
    void this.enqueue(
      key,
      action,
      async () => {
        const id = this.spreadsheetId();
        if (!id) return;
        await this.sheets.ensureSheet(
          id,
          this.sheetName(key),
          SHEETS[key].columns,
        );
        await this.sheets.setColumnByIds(
          id,
          this.sheetName(key),
          ids,
          'deletedAt',
          time(new Date()),
        );
      },
      ids.map((x) => ({ id: x })),
    ).catch(() => undefined);
  }

  private async write(key: SheetKey, rows: Row[]) {
    const id = this.spreadsheetId();
    if (!id || !rows.length) return;
    await this.sheets.ensureSheet(id, this.sheetName(key), SHEETS[key].columns);
    await this.sheets.upsertRows(id, this.sheetName(key), rows);
  }

  /** Runs after the previous write of the same tab; a failure is reported (DB, errors tab, e-mail) and rethrown */
  private enqueue<T>(
    key: SheetKey,
    action: string,
    job: () => Promise<T>,
    payload?: unknown,
  ): Promise<T | undefined> {
    const run = (this.queues.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(job)
      .catch(async (error: unknown) => {
        await this.errors.report(
          this.sheetName(key),
          action,
          error,
          payload ?? { action },
        );
        throw error;
      });
    this.queues.set(key, run);
    return run;
  }

  private spreadsheetId() {
    const id = this.config.get<string>('PROJECTS_SPREADSHEET_ID');
    if (!id)
      this.logger.warn(
        'PROJECTS_SPREADSHEET_ID is not set: sheets are not synced',
      );
    return id;
  }
}
