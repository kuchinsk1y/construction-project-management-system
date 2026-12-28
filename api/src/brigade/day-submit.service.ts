import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { BrigadeForeman } from '../auth/access';
import { PrismaService } from '../prisma/prisma.service';
import { DayFormService, type DayForm } from './day-form.service';
import type { SubmitDayDto, SubmitRowDto } from './day-submit.dto';
import { DayNotifyService } from './day-notify.service';
import { StbrSheetsService, type StbrDay } from './stbr-sheets.service';
import { TmaBrigadeClient } from './tma/tma-brigade.client';
import type { TmaAbsenceType } from './tma/tma-brigade.types';

/** A person works at most this many hours a day (all lines together), as in ST_BR */
export const MAX_DAY_HOURS = 16;

/** Name of a TMA absence in the ST_BR journal and its fine (PLN, negative) */
export const ABSENCES: Record<TmaAbsenceType, { name: string; fine: number }> =
  {
    vacation: { name: 'Urlop', fine: 0 },
    sick: { name: 'Chory', fine: 0 },
    day_off: { name: 'Wolne', fine: 0 },
    dismissed: { name: 'Zwolniony', fine: 0 },
    absence: { name: 'Absencja', fine: -300 },
    drunk: { name: 'Pijaństwo', fine: -1000 },
    drunk_on_site: { name: 'Pijaństwo budowa', fine: -3000 },
  };

/** ISPIK workers are rated on Fridays and get the amount counted (as in ST_BR) */
export const isIspik = (company: string) =>
  company.toLowerCase().includes('ispik');

type Project = DayForm['projects'][number];
type WorkType = Project['workTypes'][number];
type Crew = DayForm['crew'][number];

/** One line ready for work_hours (and the ST_BR journal) */
type Line = {
  person: {
    id: string;
    name: string;
    company: string;
    position: string;
    rate: number | null;
  };
  project: Project;
  workType: WorkType;
  hours: number;
  /** QR check-in the hours come from; null on the foreman's own line */
  checkInId: string | null;
  isForeman: boolean;
  /** Friday rating (ISPIK), else null */
  rating: number | null;
  surcharges: Array<{ id: string; ratePerHour: number }>;
  note: string;
};

const isHalf = (n: number) => Number.isInteger(n * 2);
const fail = (message: string): never => {
  throw new BadRequestException(message);
};

/**
 * «Zapisz» of the day form, as ST_BR did it: worker lines (work_hours), the foreman's own line,
 * quantities of the works (daily_reports) — in one transaction, one day per foreman.
 * Everything is checked again against TMA and ERP (the app is not trusted).
 * After the commit the day goes to the ST_BR Google sheets in the background.
 */
@Injectable()
export class DaySubmitService {
  private readonly logger = new Logger(DaySubmitService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dayForm: DayFormService,
    private readonly sheets: StbrSheetsService,
    private readonly notify: DayNotifyService,
    private readonly tma: TmaBrigadeClient,
  ) {}

  async submit(foreman: BrigadeForeman, dto: SubmitDayDto) {
    const managerId = Number(foreman.id);
    if (!Number.isSafeInteger(managerId))
      throw new ForbiddenException('Nieprawidłowy identyfikator brygadzisty');

    // Sent again (e.g. the answer was lost): the day is already there
    const same = await this.prisma.brigade_day_reports.findUnique({
      where: { id: dto.id },
    });
    if (same) {
      if (same.manager_id !== managerId)
        throw new ConflictException('Ten wpis należy do innego brygadzisty');
      return this.answer(same.id, true);
    }

    const form = await this.dayForm.get(foreman, dto.date);
    if (!form.dayOpen)
      fail('Ten dzień nie jest otwarty w TMA — nie można go zapisać.');
    if (form.alreadyFilled)
      throw new ConflictException('Dane na wybraną datę już istnieją.');

    const managerName = `${foreman.firstName} ${foreman.lastName}`.trim();
    const lines = [
      ...this.workerLines(form, dto),
      this.foremanLine(form, dto, foreman, managerName),
    ];
    const works = this.works(form, dto, lines);
    const day: StbrDay = {
      id: dto.id,
      date: dto.date,
      foreman: {
        id: foreman.id,
        name: managerName,
        lastFirst: `${foreman.lastName} ${foreman.firstName}`.trim(),
      },
      lines: lines.map((l) => ({
        ...l,
        projectName: l.project.name,
        workTypeName: l.workType.name,
      })),
      absences: this.absences(form),
      works: works.map((w) => ({
        projectName: w.project.name,
        workTypeName: w.workType.name,
        people: w.people,
        quantity: w.quantity,
        note: w.note,
      })),
    };

    const workDate = new Date(`${dto.date}T00:00:00Z`);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.brigade_day_reports.create({
          data: {
            id: dto.id,
            work_date: workDate,
            manager_id: managerId,
            manager_name: managerName,
          },
        });
        for (const l of lines) {
          await tx.work_hours.create({
            data: {
              day_report_id: dto.id,
              work_date: workDate,
              project_id: l.project.isService ? null : l.project.id,
              work_type_id: l.workType.id.startsWith('pv:')
                ? null
                : l.workType.id,
              project_name: l.project.name,
              work_type_name: l.workType.name,
              manager_id: managerId,
              manager_name: managerName,
              worker_id: BigInt(l.person.id),
              worker_name: l.person.name,
              worker_company_name: l.person.company,
              position: l.person.position,
              work_day_event_id: l.checkInId,
              hours: l.hours,
              rate: l.person.rate,
              note: l.note,
              surcharges: {
                create: l.surcharges.map((s) => ({
                  surcharge_id: s.id,
                  rate_per_hour: s.ratePerHour,
                })),
              },
            },
          });
        }
        // "Serwis" has no ERP project: its quantities only go to the ST_BR sheet
        const reports = works.filter((w) => !w.project.isService);
        if (reports.length) {
          await tx.daily_reports.createMany({
            data: reports.map((w) => ({
              day_report_id: dto.id,
              report_date: workDate,
              project_id: w.project.id,
              work_type_id: w.workType.id,
              actual_workers: w.people,
              actual_hours: w.hours,
              actual_quantity: w.quantity,
              note: w.note,
              responsible_id: w.workType.responsibleId,
            })),
          });
        }
      });
    } catch (e) {
      // The same foreman and day written meanwhile (another device)
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Dane na wybraną datę już istnieją.');
      }
      throw e;
    }

    this.logger.log(
      `Day ${dto.date} of foreman ${foreman.id}: ${lines.length} lines, ${works.length} works`,
    );
    this.sheets.writeDay(day);
    // «Potwierdzenie robót» to the people responsible (Serwis has none in ERP)
    const card = await this.tma.foremanByPhone(foreman.phone).catch(() => null);
    this.notify.notifyDay({
      dayReportId: dto.id,
      date: dto.date,
      foreman: {
        name: managerName,
        telegramId: card?.foreman.telegramId ?? null,
      },
      works: works.filter((w) => !w.project.isService),
    });
    return this.answer(dto.id, false);
  }

  private async answer(id: string, repeated: boolean) {
    const [lines, works] = await Promise.all([
      this.prisma.work_hours.aggregate({
        where: { day_report_id: id },
        _count: true,
        _sum: { hours: true },
      }),
      this.prisma.daily_reports.count({ where: { day_report_id: id } }),
    ]);
    return {
      id,
      repeated,
      lines: lines._count,
      hours: Number(lines._sum.hours ?? 0),
      works,
    };
  }

  // --- checks ---

  /** Lines of the crew: only people working that day (check-in, no absence), on the projects they checked in on */
  private workerLines(form: DayForm, dto: SubmitDayDto): Line[] {
    const crew = new Map(form.crew.map((w) => [w.key, w]));
    const working = form.crew.filter((w) => w.checkIns.length > 0 && !w.status);
    const sent = new Map(dto.workers.map((w) => [w.key, w]));
    if (sent.size !== dto.workers.length)
      fail('Karta pracownika jest wysłana dwa razy.');

    for (const w of working)
      if (!sent.get(w.key)?.rows.length) fail(`Brak karty: ${w.name}.`);

    const lines: Line[] = [];
    for (const entry of dto.workers) {
      const worker = crew.get(entry.key);
      if (!worker || !working.includes(worker))
        fail('Karta osoby spoza brygady lub bez odbicia w tym dniu.');
      const w = worker as Crew;
      if (form.isFriday && isIspik(w.company) && !entry.rating)
        fail(`Brak oceny (piątek): ${w.name}.`);
      if (entry.rating && !(form.isFriday && isIspik(w.company)))
        fail(`Ocena tylko w piątek i dla ISPIK: ${w.name}.`);

      let total = 0;
      for (const row of entry.rows) {
        const line = this.workerLine(form, w, row, entry.rating || null);
        total += line.hours;
        lines.push(line);
      }
      if (total > MAX_DAY_HOURS)
        fail(`${w.name}: razem ponad ${MAX_DAY_HOURS} h.`);
    }
    return lines;
  }

  private workerLine(
    form: DayForm,
    w: Crew,
    row: SubmitRowDto,
    rating: number | null,
  ): Line {
    const checkIn = w.checkIns.find((c) => c.projectId === row.projectId);
    if (!checkIn) fail(`${w.name}: brak odbicia na tym obiekcie.`);
    const project =
      form.projects.find((p) => p.id === row.projectId && !p.isService) ??
      fail(`${w.name}: obiekt spoza listy brygadzisty.`);
    const workType =
      this.workType(project, row.workType) ??
      fail(`${w.name}: wybierz rodzaj roboty tego obiektu.`);
    if (!(row.hours > 0) || !isHalf(row.hours))
      fail(`${w.name}: godziny większe niż 0, co 0,5.`);
    const surcharges = [...new Set(row.surchargeIds)].map(
      (id) =>
        form.surcharges.find((s) => s.id === id) ??
        fail(`${w.name}: dopłata nie obowiązuje w tym dniu.`),
    );
    return {
      person: {
        id: w.id,
        name: w.name,
        company: w.company,
        position: w.position,
        rate: w.rate,
      },
      project,
      workType,
      hours: row.hours,
      checkInId: checkIn!.id,
      isForeman: false,
      rating,
      surcharges: surcharges.map((s) => ({
        id: s.id,
        ratePerHour: s.ratePerHour,
      })),
      note: row.note.trim(),
    };
  }

  /** The foreman's own card: one line, no check-in, no surcharges (ST_BR foreman log) */
  private foremanLine(
    form: DayForm,
    dto: SubmitDayDto,
    foreman: BrigadeForeman,
    name: string,
  ): Line {
    const f = dto.foreman;
    const project =
      form.projects.find((p) => p.id === f.projectId) ??
      fail('Twoja karta: wybierz obiekt.');
    const workType =
      this.workType(project, f.workType) ??
      fail('Twoja karta: wybierz rodzaj roboty.');
    if (!(f.hours > 0) || !isHalf(f.hours))
      fail('Twoja karta: godziny większe niż 0, co 0,5.');
    return {
      person: {
        id: foreman.id,
        name,
        company: '',
        position: 'St. brygadzista',
        rate: null,
      },
      project,
      workType,
      hours: f.hours,
      checkInId: null,
      isForeman: true,
      rating: null,
      surcharges: [],
      note: f.note.trim(),
    };
  }

  /** "wt:<id>" of the form → a work type of the project ("Serwis": also "pv:<name>") */
  private workType(project: Project, value: string): WorkType | undefined {
    if (!value.startsWith('wt:')) return undefined;
    return project.workTypes.find((w) => w.id === value.slice(3));
  }

  /**
   * Second step: exactly one entry per work of the cards (project × work type).
   * People are counted here; hours and quantity are as the foreman typed them.
   */
  private works(form: DayForm, dto: SubmitDayDto, lines: Line[]) {
    const byKey = new Map<
      string,
      { project: Project; workType: WorkType; people: Set<string> }
    >();
    for (const l of lines) {
      const key = `${l.project.id}|${l.workType.id}`;
      const item = byKey.get(key) ?? {
        project: l.project,
        workType: l.workType,
        people: new Set<string>(),
      };
      item.people.add(l.person.id);
      byKey.set(key, item);
    }
    const sent = new Map(
      dto.works.map((w) => [`${w.projectId}|${w.workTypeId}`, w]),
    );
    if (
      sent.size !== dto.works.length ||
      sent.size !== byKey.size ||
      [...sent.keys()].some((k) => !byKey.has(k))
    ) {
      fail(
        'Roboty dnia nie zgadzają się z kartami — wróć do kart i zapisz ponownie.',
      );
    }
    return [...byKey].map(([key, item]) => {
      const w = sent.get(key)!;
      if (!(w.hours > 0) || !isHalf(w.hours))
        fail(`${item.workType.name}: godziny większe niż 0, co 0,5.`);
      return {
        ...item,
        people: item.people.size,
        hours: w.hours,
        quantity: w.quantity,
        note: w.note.trim(),
      };
    });
  }

  /** Crew absent that day (TMA): written to the ST_BR journal with 0 h and the fine, as ST_BR did */
  private absences(form: DayForm): StbrDay['absences'] {
    return form.crew
      .filter((w) => w.status)
      .map((w) => ({
        person: {
          id: w.id,
          name: w.name,
          company: w.company,
          position: w.position,
          rate: w.rate,
        },
        projectName:
          form.projects.find((p) => p.id === w.projectId)?.name ?? '',
        ...ABSENCES[w.status!],
      }));
  }
}
