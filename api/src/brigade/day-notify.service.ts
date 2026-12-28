import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleSheetsService } from '../google-sheets/google-sheets.service';
import { PrismaService } from '../prisma/prisma.service';

const TIMEOUT_MS = 8_000;

/** One work of the written day (second step), with who answers for it */
export type NotifyWork = {
  project: { id: string; name: string };
  workType: {
    name: string;
    departmentId: string | null;
    responsibleId: number | null;
  };
  people: number;
  hours: number;
  note: string;
};

export type NotifyDay = {
  dayReportId: string;
  date: string;
  foreman: { name: string; telegramId: string | null };
  works: NotifyWork[];
};

type Decision = 'approved' | 'declined';

/**
 * «Potwierdzenie robót» in Telegram after a day is written, as ST_BR sends it:
 * - one message per project × department, to the person responsible for those works in ERP
 *   (foreman of the department on the project, else the project manager), with ✅ / ❌ buttons;
 * - the foreman confirming his own works gets no message: approved at once;
 * - every message is logged (brigade_notifications + the ST_BR notification_logs sheet);
 * - a button press marks the log, takes the buttons off and tells the foreman.
 *
 * Bot: TELEGRAM_AUTH_BOT_TOKEN (else TELEGRAM_BOT_TOKEN). Outside production nothing reaches real people:
 * every message goes to BRIGADE_NOTIFY_TEST_CHAT_ID, or is only logged when it is empty.
 */
@Injectable()
export class DayNotifyService {
  private readonly logger = new Logger(DayNotifyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sheets: GoogleSheetsService,
    private readonly config: ConfigService,
  ) {}

  /** In the background: the day is already written, a Telegram problem never undoes it */
  notifyDay(day: NotifyDay) {
    void this.send(day).catch((error: unknown) =>
      this.logger.error(
        `Notifications of day ${day.dayReportId} failed: ${(error as Error).message}`,
      ),
    );
  }

  private async send(day: NotifyDay) {
    const groups = new Map<
      string,
      {
        project: NotifyWork['project'];
        departmentId: string | null;
        responsibleId: number | null;
        works: NotifyWork[];
      }
    >();
    for (const w of day.works) {
      const key = `${w.project.id}|${w.workType.departmentId ?? ''}`;
      const group = groups.get(key) ?? {
        project: w.project,
        departmentId: w.workType.departmentId,
        responsibleId: w.workType.responsibleId,
        works: [],
      };
      group.works.push(w);
      groups.set(key, group);
    }
    if (!groups.size) return;

    const ids = [
      ...new Set(
        [...groups.values()]
          .map((g) => g.responsibleId)
          .filter((id): id is number => id !== null),
      ),
    ];
    const people = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            telegramId: true,
          },
        })
      ).map((u) => [
        u.id,
        {
          name: `${u.firstName} ${u.lastName}`.trim(),
          telegramId: u.telegramId?.toString() ?? null,
        },
      ]),
    );

    const token = this.token();
    let logId = Date.now();
    const logged: Array<{
      id: string;
      status: string;
      message: string;
      to: string;
      toTelegram: string;
      project: string;
    }> = [];

    for (const g of groups.values()) {
      const to =
        g.responsibleId !== null ? people.get(g.responsibleId) : undefined;
      const message = this.message(day, g.project.name, g.works);
      const base = {
        day_report_id: day.dayReportId,
        log_id: String(logId++),
        project_id: g.project.id,
        project_name: g.project.name,
        department_id: g.departmentId ? BigInt(g.departmentId) : null,
        recipient_id: g.responsibleId,
        recipient_name: to?.name ?? '',
        recipient_telegram: to?.telegramId ? BigInt(to.telegramId) : null,
        foreman_name: day.foreman.name,
        foreman_telegram: day.foreman.telegramId
          ? BigInt(day.foreman.telegramId)
          : null,
        message,
      };

      let status = 'sent';
      let error: string | null = null;
      let sentTo: { chatId: string; messageId: number } | null = null;
      if (!to) {
        status = 'failed';
        error = 'Brak osoby odpowiedzialnej w ERP';
      } else if (to.telegramId && to.telegramId === day.foreman.telegramId) {
        // ST_BR: the foreman confirming his own works is not asked
        status = 'approved';
      } else if (!to.telegramId) {
        status = 'failed';
        error = `${to.name}: brak Telegram w ERP`;
      } else {
        const notification = await this.prisma.brigade_notifications.create({
          data: { ...base, status: 'sending' },
        });
        try {
          sentTo = await this.deliver(
            token,
            to.telegramId,
            message,
            keyboard(notification.id),
          );
          if (!sentTo) {
            status = 'failed';
            error =
              'Nie wysłano: poza produkcją bez BRIGADE_NOTIFY_TEST_CHAT_ID';
          }
        } catch (e) {
          status = 'failed';
          error = (e as Error).message;
        }
        await this.prisma.brigade_notifications.update({
          where: { id: notification.id },
          data: {
            status,
            error,
            chat_id: sentTo ? BigInt(sentTo.chatId) : null,
            message_id: sentTo?.messageId ?? null,
          },
        });
        logged.push({
          id: base.log_id,
          status: error ? `failed: ${error}` : status,
          message,
          to: to.name,
          toTelegram: to.telegramId,
          project: g.project.name,
        });
        continue;
      }
      await this.prisma.brigade_notifications.create({
        data: {
          ...base,
          status,
          error,
          decided_at: status === 'approved' ? new Date() : null,
        },
      });
      logged.push({
        id: base.log_id,
        status: error ? `failed: ${error}` : status,
        message,
        to: to?.name ?? '',
        toTelegram: to?.telegramId ?? '',
        project: g.project.name,
      });
    }

    await this.log(day, logged);
    this.logger.log(
      `Day ${day.date} of ${day.foreman.name}: ${logged.length} confirmation(s) — ${logged.map((l) => l.status).join(', ')}`,
    );
  }

  /** A ✅ / ❌ press (Telegram webhook): mark it, take the buttons off, tell the foreman */
  async handleUpdate(update: Record<string, unknown>) {
    const query = update.callback_query as
      | {
          id: string;
          data?: string;
          from?: { id: number; first_name?: string; last_name?: string };
          message?: { chat?: { id: number }; message_id?: number };
        }
      | undefined;
    if (!query) return;
    const token = this.token();
    const [prefix, action, id] = (query.data ?? '').split('|');
    if (
      prefix !== 'bn' ||
      (action !== 'a' && action !== 'd') ||
      !UUID.test(id ?? '')
    ) {
      await this.call(token, 'answerCallbackQuery', {
        callback_query_id: query.id,
      }).catch(() => undefined);
      return;
    }

    const notification = await this.prisma.brigade_notifications.findUnique({
      where: { id },
    });
    // Only the message the buttons were sent with counts (and so only its chat)
    const sameMessage =
      notification?.chat_id?.toString() === String(query.message?.chat?.id) &&
      notification?.message_id === query.message?.message_id;
    if (!notification || !sameMessage) {
      await this.call(token, 'answerCallbackQuery', {
        callback_query_id: query.id,
        text: 'Nie znaleziono wpisu',
      });
      return;
    }
    if (
      notification.status === 'approved' ||
      notification.status === 'declined'
    ) {
      await this.call(token, 'answerCallbackQuery', {
        callback_query_id: query.id,
        text: 'Już rozpatrzone',
      });
      return;
    }

    const decision: Decision = action === 'a' ? 'approved' : 'declined';
    // Only one press wins, even when two arrive at once
    const won = await this.prisma.brigade_notifications.updateMany({
      where: { id, status: notification.status },
      data: { status: decision, decided_at: new Date() },
    });
    if (!won.count) {
      await this.call(token, 'answerCallbackQuery', {
        callback_query_id: query.id,
        text: 'Już rozpatrzone',
      });
      return;
    }

    const who =
      [query.from?.first_name, query.from?.last_name]
        .filter(Boolean)
        .join(' ') || notification.recipient_name;
    const label = decision === 'approved' ? '✅ Zaakceptowano' : '❌ Odrzucono';
    await this.call(token, 'answerCallbackQuery', {
      callback_query_id: query.id,
      text: label,
    }).catch(() => undefined);
    await this.call(token, 'editMessageText', {
      chat_id: notification.chat_id!.toString(),
      message_id: notification.message_id,
      text: `${notification.message}\n\n<b>${label}</b> — ${esc(who)}`,
      parse_mode: 'HTML',
    }).catch((e: Error) =>
      this.logger.warn(`Editing confirmation ${id} failed: ${e.message}`),
    );

    const day = await this.prisma.brigade_day_reports.findUnique({
      where: { id: notification.day_report_id },
      select: { work_date: true },
    });
    const date = day ? plDate(day.work_date.toISOString().slice(0, 10)) : '';
    if (notification.foreman_telegram) {
      const answer = [
        `<b>${decision === 'approved' ? 'Zweryfikowane roboty' : 'Odrzucone roboty'}</b>`,
        `<b>Od:</b> <u>${esc(who)}</u>`,
        `<b>Do:</b> <u>${esc(notification.foreman_name)}</u>`,
        `<b>Obiekt:</b> <u>${esc(notification.project_name)}</u>`,
        `<b>Data:</b> <u>${date}</u>`,
      ].join('\n');
      await this.deliver(
        token,
        notification.foreman_telegram.toString(),
        answer,
      ).catch((e: Error) =>
        this.logger.warn(`Answer to the foreman of ${id} failed: ${e.message}`),
      );
    }
    await this.setLogStatus(notification.log_id, decision);
  }

  /** Text exactly as ST_BR builds it: works of one project, people and hours each, remarks */
  private message(day: NotifyDay, project: string, works: NotifyWork[]) {
    const rows = [...works]
      .sort((a, b) => a.workType.name.localeCompare(b.workType.name, 'pl'))
      .map((w) => {
        const note = w.note ? `\n\t\t<i>Uwagi: ${esc(w.note)}</i>` : '';
        return `\t\t${esc(w.workType.name)}\n\t\t<i>Pracowniki: ${w.people} (${hoursText(w.hours)} godz)</i>${note}\n`;
      })
      .join('\n');
    return (
      `<b>Potwierdzenie robót\nOd:</b> <u>${esc(day.foreman.name)}</u>\n` +
      `<b>Data:</b> <u>${plDate(day.date)}</u>\n\n` +
      `______________________________\n` +
      `Obiekt: <b>${esc(project)}</b>\n\n` +
      `${rows}\n` +
      `<b>Zaakceptuj lub odrzuć</b>`
    );
  }

  /** Sends to the person, or outside production to the test chat; null = not sent (no test chat) */
  private async deliver(
    token: string,
    chatId: string,
    text: string,
    replyMarkup?: object,
  ) {
    const production = process.env.NODE_ENV === 'production';
    const target = production
      ? chatId
      : this.config.get<string>('BRIGADE_NOTIFY_TEST_CHAT_ID')?.trim();
    if (!target) return null;
    const sent = await this.call<{ message_id: number; chat: { id: number } }>(
      token,
      'sendMessage',
      {
        chat_id: target,
        text: production ? text : `${text}\n\n<i>[test — do: ${chatId}]</i>`,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      },
    );
    return { chatId: String(sent.chat.id), messageId: sent.message_id };
  }

  private async call<T = unknown>(
    token: string,
    method: string,
    body: object,
  ): Promise<T> {
    if (!token) throw new Error('Brak tokenu bota Telegram');
    const response = await fetch(
      `https://api.telegram.org/bot${token}/${method}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    const json = (await response.json().catch(() => null)) as {
      ok?: boolean;
      result?: T;
      description?: string;
    } | null;
    if (!response.ok || !json?.ok)
      throw new Error(
        `Telegram ${method} ${response.status}: ${json?.description ?? 'unknown error'}`,
      );
    return json.result as T;
  }

  private token() {
    return (
      this.config.get<string>('TELEGRAM_AUTH_BOT_TOKEN')?.trim() ||
      this.config.get<string>('TELEGRAM_BOT_TOKEN')?.trim() ||
      ''
    );
  }

  /** ST_BR notification_logs sheet (next to the work journal); skipped when the journal is not configured */
  private async log(
    day: NotifyDay,
    rows: Array<{
      id: string;
      status: string;
      message: string;
      to: string;
      toTelegram: string;
      project: string;
    }>,
  ) {
    const sheet = this.logSheet();
    if (!sheet || !rows.length) return;
    const now = stamp();
    try {
      await this.sheets.appendByHeaders(
        sheet.id,
        sheet.name,
        rows.map((r) => ({
          id: `'${r.id}`,
          created_at: now,
          date: plDate(day.date),
          project: r.project,
          user_from: day.foreman.name,
          user_from_tgid: day.foreman.telegramId
            ? `'${day.foreman.telegramId}`
            : '',
          user_to: r.to,
          user_to_tgid: r.toTelegram ? `'${r.toTelegram}` : '',
          message: r.message,
          status: r.status,
          updated_at: now,
        })),
      );
    } catch (error) {
      this.logger.warn(`notification_logs sheet: ${(error as Error).message}`);
    }
  }

  private async setLogStatus(logId: string, status: Decision) {
    const sheet = this.logSheet();
    if (!sheet) return;
    try {
      await this.sheets.setColumnByIds(
        sheet.id,
        sheet.name,
        [logId],
        'status',
        status,
      );
      await this.sheets.setColumnByIds(
        sheet.id,
        sheet.name,
        [logId],
        'updated_at',
        stamp(),
      );
    } catch (error) {
      this.logger.warn(
        `notification_logs sheet, status of ${logId}: ${(error as Error).message}`,
      );
    }
  }

  private logSheet() {
    const id = this.config
      .get<string>('STBR_WORK_JOURNAL_SPREADSHEET_ID')
      ?.trim();
    if (!id) return null;
    return {
      id,
      name:
        this.config.get<string>('STBR_NOTIFICATION_LOGS_SHEET_NAME')?.trim() ||
        'notification_logs',
    };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Buttons as in ST_BR; callback data: bn|a|<id> / bn|d|<id> (fits Telegram's 64 bytes) */
function keyboard(id: string) {
  return {
    inline_keyboard: [
      [{ text: '✅ Підтвердити', callback_data: `bn|a|${id}` }],
      [{ text: '❌ Відхилити', callback_data: `bn|d|${id}` }],
    ],
  };
}

const esc = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
/** 2026-12-16 → 16.12.2026 */
const plDate = (iso: string) => iso.split('-').reverse().join('.');
/** 8 → "8", 7.5 → "7,5" (as ST_BR) */
const hoursText = (h: number) =>
  Number.isInteger(h)
    ? String(h)
    : h.toFixed(2).replace('.', ',').replace(/0$/, '').replace(/,$/, '');
/** "2026-12-17 10:27:56" in Polish time */
const stamp = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Warsaw',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date());
