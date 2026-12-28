import { ConfigService } from '@nestjs/config';
import type { GoogleSheetsService } from '../google-sheets/google-sheets.service';
import type { PrismaService } from '../prisma/prisma.service';
import { DayNotifyService, type NotifyDay } from './day-notify.service';

const DAY_ID = '00000000-0000-4000-8000-000000000001';
const NOTE_ID = '00000000-0000-4000-8000-0000000000aa';

const day: NotifyDay = {
  dayReportId: DAY_ID,
  date: '2026-12-16',
  foreman: { name: 'Oleksandr Berlinskyi', telegramId: '700' },
  works: [
    // Kłodowa, Montaż → Nowak (has Telegram): one message with both works
    {
      project: { id: 'p1', name: 'Kłodowa' },
      workType: { name: '5. Panele PV', departmentId: '1', responsibleId: 1 },
      people: 4,
      hours: 32,
      note: 'sektor B',
    },
    {
      project: { id: 'p1', name: 'Kłodowa' },
      workType: { name: '4. Konstrukcja', departmentId: '1', responsibleId: 1 },
      people: 2,
      hours: 15.5,
      note: '',
    },
    // Kłodowa, Elektryka → the foreman himself: approved without a message
    {
      project: { id: 'p1', name: 'Kłodowa' },
      workType: { name: 'Kable DC', departmentId: '2', responsibleId: 2 },
      people: 1,
      hours: 8,
      note: '',
    },
    // Other project → person without Telegram: failed, logged
    {
      project: { id: 'p2', name: 'Poznań' },
      workType: { name: 'Pale', departmentId: '1', responsibleId: 3 },
      people: 3,
      hours: 24,
      note: '',
    },
  ],
};

function setup(env: Record<string, string>) {
  const rows: Array<Record<string, unknown>> = [];
  const prisma = {
    user: {
      findMany: jest.fn(() =>
        Promise.resolve([
          { id: 1, firstName: 'Jan', lastName: 'Nowak', telegramId: 500n },
          {
            id: 2,
            firstName: 'Oleksandr',
            lastName: 'Berlinskyi',
            telegramId: 700n,
          },
          { id: 3, firstName: 'Ewa', lastName: 'Lis', telegramId: null },
        ]),
      ),
    },
    brigade_notifications: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, id: NOTE_ID };
        rows.push(row);
        return Promise.resolve(row);
      }),
      update: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        Object.assign(rows.find((r) => r.id === NOTE_ID)!, data);
        return Promise.resolve();
      }),
      findUnique: jest.fn(() =>
        Promise.resolve(rows.find((r) => r.id === NOTE_ID)),
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { status: string };
          data: Record<string, unknown>;
        }) => {
          const row = rows.find((r) => r.id === NOTE_ID)!;
          if (row.status !== where.status) return Promise.resolve({ count: 0 });
          Object.assign(row, data);
          return Promise.resolve({ count: 1 });
        },
      ),
    },
    brigade_day_reports: {
      findUnique: jest.fn(() =>
        Promise.resolve({ work_date: new Date('2026-12-16T00:00:00Z') }),
      ),
    },
  };
  const sheets = {
    appendByHeaders: jest.fn(() => Promise.resolve()),
    setColumnByIds: jest.fn(() => Promise.resolve(1)),
  };
  const service = new DayNotifyService(
    prisma as unknown as PrismaService,
    sheets as unknown as GoogleSheetsService,
    new ConfigService({
      TELEGRAM_BOT_TOKEN: 'T',
      STBR_WORK_JOURNAL_SPREADSHEET_ID: 'journal',
      ...env,
    }),
  );
  return { service, prisma, sheets, rows };
}

const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
beforeEach(() => {
  calls.length = 0;
  global.fetch = jest.fn((url: string, init: { body: string }) => {
    const method = url.split('/').pop()!;
    calls.push({
      method,
      body: JSON.parse(init.body) as Record<string, unknown>,
    });
    const result =
      method === 'sendMessage' ? { message_id: 42, chat: { id: 999 } } : true;
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ ok: true, result }),
    });
  }) as unknown as typeof fetch;
});
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('DayNotifyService', () => {
  it('asks per project × department, like ST_BR', async () => {
    const { service, rows, sheets } = setup({
      BRIGADE_NOTIFY_TEST_CHAT_ID: '999',
    });
    service.notifyDay(day);
    await flush();
    await flush();

    expect(
      rows.map((r) => [r.project_name, r.recipient_name, r.status]),
    ).toEqual([
      ['Kłodowa', 'Jan Nowak', 'sent'],
      ['Kłodowa', 'Oleksandr Berlinskyi', 'approved'],
      ['Poznań', 'Ewa Lis', 'failed'],
    ]);
    // One message only; outside production it goes to the test chat
    expect(calls).toHaveLength(1);
    const text = calls[0].body.text as string;
    expect(calls[0].body.chat_id).toBe('999');
    expect(text).toContain(
      '<b>Potwierdzenie robót\nOd:</b> <u>Oleksandr Berlinskyi</u>',
    );
    expect(text).toContain('<b>Data:</b> <u>16.12.2026</u>');
    expect(text).toContain(
      '\t\t4. Konstrukcja\n\t\t<i>Pracowniki: 2 (15,5 godz)</i>',
    );
    expect(text).toContain('<i>Uwagi: sektor B</i>');
    expect(calls[0].body.reply_markup).toEqual({
      inline_keyboard: [
        [{ text: '✅ Підтвердити', callback_data: `bn|a|${NOTE_ID}` }],
        [{ text: '❌ Відхилити', callback_data: `bn|d|${NOTE_ID}` }],
      ],
    });
    expect(sheets.appendByHeaders).toHaveBeenCalledWith(
      'journal',
      'notification_logs',
      expect.any(Array),
    );
  });

  it('sends nothing outside production without a test chat', async () => {
    const { service, rows } = setup({});
    service.notifyDay(day);
    await flush();
    await flush();
    expect(calls).toHaveLength(0);
    expect(rows[0]).toMatchObject({ status: 'failed' });
  });

  it('a press marks the answer once and tells the foreman', async () => {
    const { service, rows, sheets } = setup({
      BRIGADE_NOTIFY_TEST_CHAT_ID: '999',
    });
    service.notifyDay(day);
    await flush();
    await flush();
    calls.length = 0;

    const press = {
      callback_query: {
        id: 'q1',
        data: `bn|a|${NOTE_ID}`,
        from: { id: 999, first_name: 'Jan', last_name: 'Nowak' },
        message: { chat: { id: 999 }, message_id: 42 },
      },
    };
    await service.handleUpdate(press);
    expect(rows[0].status).toBe('approved');
    expect(calls.map((c) => c.method)).toEqual([
      'answerCallbackQuery',
      'editMessageText',
      'sendMessage',
    ]);
    expect(calls[2].body.text).toContain('Zweryfikowane roboty');
    expect(sheets.setColumnByIds).toHaveBeenCalledWith(
      'journal',
      'notification_logs',
      [rows[0].log_id],
      'status',
      'approved',
    );

    calls.length = 0;
    await service.handleUpdate({
      callback_query: {
        ...press.callback_query,
        id: 'q2',
        data: `bn|d|${NOTE_ID}`,
      },
    });
    expect(rows[0].status).toBe('approved');
    expect(calls).toEqual([
      {
        method: 'answerCallbackQuery',
        body: { callback_query_id: 'q2', text: 'Już rozpatrzone' },
      },
    ]);
  });
});
