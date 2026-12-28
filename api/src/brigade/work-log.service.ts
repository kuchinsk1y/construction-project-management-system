import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BrigadeForeman } from '../auth/access';
import { PrismaService } from '../prisma/prisma.service';

export const WORK_LOG_MAX_DAYS = 14;

/** Meaning of a row: the app colours it by this */
export type RowKind = 'work' | 'extra' | 'day_off' | 'vacation' | 'sick' | 'dismissed' | 'absence' | 'penalty';

export type WorkLogRow = {
  project: { id: string | null; name: string } | null;
  workType: { id: string | null; name: string; kind: RowKind };
  hours: number;
  /** Surcharge per hour in PLN (e.g. "trudne warunki"); null = none */
  surcharge: { ratePerHour: number } | null;
  note: string | null;
};

export type WorkLog = {
  from: string;
  to: string;
  /** "erp": days sent with «Zapisz» (brigade_day_reports + work_hours) */
  source: 'erp';
  generatedAt: string;
  days: Array<{
    date: string;
    /** Approval of the day (ERP); null for now */
    status: null;
    totals: { workers: number; hours: number };
    workers: Array<{
      worker: { id: string | null; name: string; company: string | null };
      hours: number;
      rating: number | null;
      rows: WorkLogRow[];
    }>;
  }>;
};

/**
 * History of the foreman's days sent with «Zapisz» (ERP), newest first, grouped by day → person → rows.
 * His own line is one of the people. Ratings are not stored yet (null).
 */
@Injectable()
export class WorkLogService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async get(foreman: BrigadeForeman, days: number): Promise<WorkLog> {
    const to = this.today();
    const d = new Date(`${to}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (days - 1));
    const from = d.toISOString().slice(0, 10);
    const managerId = Number(foreman.id);

    const sent = Number.isSafeInteger(managerId)
      ? await this.prisma.brigade_day_reports.findMany({
          where: { manager_id: managerId, work_date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
          orderBy: { work_date: 'desc' },
          include: {
            work_hours: {
              orderBy: [{ worker_name: 'asc' }, { created_at: 'asc' }],
              include: { surcharges: { select: { rate_per_hour: true } } },
            },
          },
        })
      : [];

    return {
      from,
      to,
      source: 'erp',
      generatedAt: new Date().toISOString(),
      days: sent.map((day) => {
        const people = new Map<string, WorkLog['days'][number]['workers'][number]>();
        for (const h of day.work_hours) {
          const id = h.worker_id.toString();
          const person = people.get(id) ?? { worker: { id, name: h.worker_name, company: h.worker_company_name || null }, hours: 0, rating: null, rows: [] };
          const hours = Number(h.hours);
          const surcharge = h.surcharges.reduce((sum, x) => sum + Number(x.rate_per_hour), 0);
          person.hours += hours;
          person.rows.push({
            project: { id: h.project_id, name: h.project_name },
            workType: { id: h.work_type_id, name: h.work_type_name, kind: 'work' },
            hours,
            surcharge: surcharge > 0 ? { ratePerHour: surcharge } : null,
            note: h.note || null,
          });
          people.set(id, person);
        }
        const workers = [...people.values()];
        return {
          date: day.work_date.toISOString().slice(0, 10),
          status: null,
          totals: { workers: workers.length, hours: workers.reduce((sum, w) => sum + w.hours, 0) },
          workers,
        };
      }),
    };
  }

  private today() {
    const timeZone = this.config.get<string>('AUTH_TIME_ZONE')?.trim() || 'Europe/Warsaw';
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  }
}

/** Work type name → meaning (Urlop, Chory, Pijaństwo… are not work) */
export function kindOf(name: string): RowKind {
  const n = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .trim();
  if (/pijanstwo/.test(n)) return 'penalty';
  if (/^absencja/.test(n)) return 'absence';
  if (/^zwolnion/.test(n)) return 'dismissed';
  if (/^chor/.test(n)) return 'sick';
  if (/^urlop/.test(n)) return 'vacation';
  if (/^wolne/.test(n)) return 'day_off';
  if (/dodatkow|\binne\b/.test(n)) return 'extra';
  return 'work';
}
