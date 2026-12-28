import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleSheetsService } from '../google-sheets/google-sheets.service';
import { SyncErrorsService } from '../google-sheets/sync-errors.service';
import { PrismaService } from '../prisma/prisma.service';

type Person = {
  id: string;
  name: string;
  company: string;
  position: string;
  rate: number | null;
};

/** A day as ST_BR wrote it: worker lines, the foreman's line, absent crew and the works' quantities */
export type StbrDay = {
  id: string;
  date: string;
  /** name = "Jan Kowalski" (journal, works); lastFirst = "Kowalski Jan" (foreman log) */
  foreman: { id: string; name: string; lastFirst: string };
  lines: Array<{
    person: Person;
    isForeman: boolean;
    projectName: string;
    workTypeName: string;
    hours: number;
    surcharges: Array<{ ratePerHour: number }>;
    rating: number | null;
    note: string;
  }>;
  absences: Array<{
    person: Person;
    projectName: string;
    name: string;
    fine: number;
  }>;
  works: Array<{
    projectName: string;
    workTypeName: string;
    people: number;
    quantity: number;
    note: string;
  }>;
};

type Target = 'journal' | 'foremanLog' | 'works';

/** The three ST_BR sheets (same files and tabs ST_BR writes to); a sheet without a spreadsheet id is skipped */
const TARGETS: Record<
  Target,
  { idEnv: string; nameEnv: string; defaultName: string }
> = {
  journal: {
    idEnv: 'STBR_WORK_JOURNAL_SPREADSHEET_ID',
    nameEnv: 'STBR_WORK_JOURNAL_SHEET_NAME',
    defaultName: 'Roboty',
  },
  foremanLog: {
    idEnv: 'STBR_FOREMAN_LOG_SPREADSHEET_ID',
    nameEnv: 'STBR_FOREMAN_LOG_SHEET_NAME',
    defaultName: 'St. brygadziści',
  },
  works: {
    idEnv: 'STBR_WORKS_SPREADSHEET_ID',
    nameEnv: 'STBR_WORKS_SHEET_NAME',
    defaultName: 'Roboty',
  },
};

const ispik = (company: string) => company.toLowerCase().includes('ispik');
/** Ids are text in the ST_BR sheets: the apostrophe keeps them from becoming numbers */
const text = (value: string) => `'${value}`;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Writes a sent day to the ST_BR Google sheets, row formats as ST_BR had them, so its reports keep working:
 * - work journal («Ewidencja robot», Roboty): one row per worker × work type, plus absent crew with 0 h and the fine;
 * - foreman log («Lista obecności», St. brygadziści): the foreman's own day;
 * - works («Ewidencja budowa», Roboty): quantity per work of a project.
 * Runs after the DB commit; a failure is reported (SyncErrors sheet, DB, e-mail) and does not undo the day.
 */
@Injectable()
export class StbrSheetsService {
  private readonly logger = new Logger(StbrSheetsService.name);
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly sheets: GoogleSheetsService,
    private readonly errors: SyncErrorsService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** In the background, one day after another (rows of two days never interleave) */
  writeDay(day: StbrDay) {
    this.queue = this.queue.catch(() => undefined).then(() => this.write(day));
  }

  private async write(day: StbrDay) {
    const stamp = this.now();
    const jobs: Array<[Target, Array<Record<string, string | number | null>>]> =
      [
        ['journal', this.journalRows(day, stamp)],
        ['foremanLog', this.foremanRows(day, stamp)],
        ['works', this.worksRows(day)],
      ];
    let written = 0;
    let configured = 0;
    for (const [target, rows] of jobs) {
      const sheet = this.sheet(target);
      if (!sheet) continue;
      configured += 1;
      try {
        await this.sheets.appendByHeaders(sheet.id, sheet.name, rows);
        written += 1;
      } catch (error) {
        await this.errors.report(sheet.name, `brigade day ${day.date}`, error, {
          dayReportId: day.id,
          target,
          rows,
        });
      }
    }
    if (configured && written === configured) {
      await this.prisma.brigade_day_reports.update({
        where: { id: day.id },
        data: { sheets_synced_at: new Date() },
      });
      this.logger.log(
        `Day ${day.date} of foreman ${day.foreman.id} written to the ST_BR sheets`,
      );
    }
  }

  /** Worker lines and absent crew, columns of the ST_BR journal */
  private journalRows(day: StbrDay, stamp: string) {
    const base = (p: Person) => ({
      data_czas_wpisu: stamp,
      data_robot: day.date,
      kierownik: day.foreman.name,
      pracownik: p.name,
      stanowisko: p.position,
      firma: p.company,
      stawka: p.rate,
      id_pracownika: text(p.id),
    });
    const work = day.lines
      .filter((l) => !l.isForeman)
      .map((l) => {
        const premia = round2(
          l.surcharges.reduce((s, x) => s + x.ratePerHour, 0),
        );
        return {
          ...base(l.person),
          obiekt: l.projectName,
          rodzaj_roboty: l.workTypeName,
          ilosc_godzin: l.hours,
          premia: premia || null,
          // Counted for ISPIK only, as in ST_BR: (rate + surcharges) × hours
          suma:
            ispik(l.person.company) && l.person.rate !== null
              ? round2((l.person.rate + premia) * l.hours)
              : 0,
          ocena: l.rating,
          komentarz: l.note,
        };
      });
    const absent = day.absences.map((a) => ({
      ...base(a.person),
      obiekt: a.projectName,
      rodzaj_roboty: a.name,
      ilosc_godzin: 0,
      premia: null,
      suma: a.fine,
      ocena: null,
      komentarz: '',
    }));
    return [...work, ...absent];
  }

  /** The foreman's own card, columns of the ST_BR foreman log */
  private foremanRows(day: StbrDay, stamp: string) {
    return day.lines
      .filter((l) => l.isForeman)
      .map((l) => ({
        timestamp: stamp,
        data: day.date,
        stanowisko: 'St. brygadzista',
        'nazwisko imie': day.foreman.lastFirst,
        obiekt: l.projectName,
        rodzaj: 'Praca',
        ilosc: l.hours,
        uwagi: l.note,
        id: text(day.foreman.id),
      }));
  }

  /** Quantities of the second step, columns of the ST_BR works sheet; ids like ST_BR (time + order) */
  private worksRows(day: StbrDay) {
    const first = Date.now();
    return day.works.map((w, i) => ({
      id: text(String(first + i)),
      foreman: day.foreman.name,
      project: w.projectName,
      job: w.workTypeName,
      employees: w.people,
      quantity: w.quantity,
      date: day.date,
      uwagi: w.note,
    }));
  }

  private sheet(target: Target) {
    const t = TARGETS[target];
    const id = this.config.get<string>(t.idEnv)?.trim();
    if (!id) return null;
    return {
      id,
      name: this.config.get<string>(t.nameEnv)?.trim() || t.defaultName,
    };
  }

  /** "2026-12-17 10:27:56" in Polish time, as ST_BR stamped its rows */
  private now() {
    const timeZone =
      this.config.get<string>('AUTH_TIME_ZONE')?.trim() || 'Europe/Warsaw';
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone,
      dateStyle: 'short',
      timeStyle: 'medium',
    }).format(new Date());
  }
}
