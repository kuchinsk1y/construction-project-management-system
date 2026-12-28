import { ConfigService } from '@nestjs/config';
import type { GoogleSheetsService } from '../google-sheets/google-sheets.service';
import type { SyncErrorsService } from '../google-sheets/sync-errors.service';
import type { PrismaService } from '../prisma/prisma.service';
import { StbrSheetsService, type StbrDay } from './stbr-sheets.service';

type Rows = Array<Record<string, string | number | null>>;

const day: StbrDay = {
  id: '00000000-0000-4000-8000-000000000001',
  date: '2026-12-16',
  foreman: {
    id: '1710340040916',
    name: 'Oleksandr Berlinskyi',
    lastFirst: 'Berlinskyi Oleksandr',
  },
  lines: [
    {
      person: {
        id: '1710340287916',
        name: 'SLISHCHUK ANDRII',
        company: 'ISPIK',
        position: 'Monter',
        rate: 26,
      },
      isForeman: false,
      projectName: 'Kłodowa',
      workTypeName: '5. Panele PV',
      hours: 5,
      surcharges: [{ ratePerHour: 2 }],
      rating: null,
      note: '',
    },
    {
      person: {
        id: '501',
        name: 'Bondarenko Oleh',
        company: 'M2Solar',
        position: 'Monter',
        rate: null,
      },
      isForeman: false,
      projectName: 'Kłodowa',
      workTypeName: '5. Panele PV',
      hours: 8.5,
      surcharges: [],
      rating: null,
      note: 'Rozładunek',
    },
    {
      person: {
        id: '1710340040916',
        name: 'Oleksandr Berlinskyi',
        company: '',
        position: 'St. brygadzista',
        rate: null,
      },
      isForeman: true,
      projectName: 'Kłodowa',
      workTypeName: '5. Panele PV',
      hours: 8,
      surcharges: [],
      rating: null,
      note: 'nadzór',
    },
  ],
  absences: [
    {
      person: {
        id: '1772440245469',
        name: 'ZANKEVICH MIKITA',
        company: 'ISPIK',
        position: 'Monter',
        rate: 25,
      },
      projectName: 'Kłodowa',
      name: 'Pijaństwo',
      fine: -1000,
    },
  ],
  works: [
    {
      projectName: 'Kłodowa',
      workTypeName: '5. Panele PV',
      people: 2,
      quantity: 120,
      note: 'sektor B',
    },
  ],
};

function setup(env: Record<string, string>) {
  const written: Record<string, Rows> = {};
  const sheets = {
    appendByHeaders: jest.fn((id: string, name: string, rows: Rows) => {
      written[`${id}/${name}`] = rows;
      return Promise.resolve();
    }),
  };
  const errors = { report: jest.fn(() => Promise.resolve()) };
  const prisma = {
    brigade_day_reports: { update: jest.fn(() => Promise.resolve()) },
  };
  const service = new StbrSheetsService(
    sheets as unknown as GoogleSheetsService,
    errors as unknown as SyncErrorsService,
    prisma as unknown as PrismaService,
    new ConfigService(env),
  );
  return { service, sheets, errors, prisma, written };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('StbrSheetsService', () => {
  const env = {
    STBR_WORK_JOURNAL_SPREADSHEET_ID: 'journal',
    STBR_FOREMAN_LOG_SPREADSHEET_ID: 'log',
    STBR_WORKS_SPREADSHEET_ID: 'works',
  };

  it('writes the three ST_BR sheets with their columns', async () => {
    const { service, written, prisma } = setup(env);
    service.writeDay(day);
    await flush();

    const journal = written['journal/Roboty'];
    expect(journal).toHaveLength(3);
    // ISPIK: (rate + surcharge) × hours; premia = surcharge per hour
    expect(journal[0]).toMatchObject({
      data_robot: '2026-12-16',
      kierownik: 'Oleksandr Berlinskyi',
      pracownik: 'SLISHCHUK ANDRII',
      obiekt: 'Kłodowa',
      rodzaj_roboty: '5. Panele PV',
      ilosc_godzin: 5,
      stawka: 26,
      premia: 2,
      suma: 140,
      id_pracownika: "'1710340287916",
    });
    // Not ISPIK: no amount
    expect(journal[1]).toMatchObject({
      ilosc_godzin: 8.5,
      suma: 0,
      premia: null,
      komentarz: 'Rozładunek',
    });
    // Absent: 0 h and the fine
    expect(journal[2]).toMatchObject({
      rodzaj_roboty: 'Pijaństwo',
      ilosc_godzin: 0,
      suma: -1000,
    });
    // The foreman is only in his log
    expect(journal.some((r) => r.stanowisko === 'St. brygadzista')).toBe(false);

    expect(written['log/St. brygadziści']).toEqual([
      expect.objectContaining({
        data: '2026-12-16',
        stanowisko: 'St. brygadzista',
        'nazwisko imie': 'Berlinskyi Oleksandr',
        obiekt: 'Kłodowa',
        rodzaj: 'Praca',
        ilosc: 8,
        uwagi: 'nadzór',
        id: "'1710340040916",
      }),
    ]);

    expect(written['works/Roboty']).toEqual([
      expect.objectContaining({
        foreman: 'Oleksandr Berlinskyi',
        project: 'Kłodowa',
        job: '5. Panele PV',
        employees: 2,
        quantity: 120,
        date: '2026-12-16',
        uwagi: 'sektor B',
      }),
    ]);
    expect(prisma.brigade_day_reports.update).toHaveBeenCalledTimes(1);
  });

  it('skips sheets without a spreadsheet id and does not mark the day', async () => {
    const { service, sheets, prisma } = setup({});
    service.writeDay(day);
    await flush();
    expect(sheets.appendByHeaders).not.toHaveBeenCalled();
    expect(prisma.brigade_day_reports.update).not.toHaveBeenCalled();
  });

  it('reports a failed sheet and leaves the day unmarked', async () => {
    const { service, sheets, errors, prisma } = setup(env);
    sheets.appendByHeaders.mockImplementationOnce(() =>
      Promise.reject(new Error('quota')),
    );
    service.writeDay(day);
    await flush();
    expect(errors.report).toHaveBeenCalledTimes(1);
    expect(sheets.appendByHeaders).toHaveBeenCalledTimes(3);
    expect(prisma.brigade_day_reports.update).not.toHaveBeenCalled();
  });
});
