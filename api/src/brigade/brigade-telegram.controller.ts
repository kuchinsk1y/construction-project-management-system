import {
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { Public } from '../auth/access';
import { DayNotifyService } from './day-notify.service';

/**
 * Telegram webhook of the bot that sends «Potwierdzenie robót» (✅ / ❌ presses).
 * Telegram sends the secret given to setWebhook (secret_token) in X-Telegram-Bot-Api-Secret-Token;
 * without BRIGADE_TELEGRAM_WEBHOOK_SECRET nothing is accepted.
 */
@Public()
@Controller('brigade/telegram')
export class BrigadeTelegramController {
  private readonly logger = new Logger(BrigadeTelegramController.name);

  constructor(
    private readonly notify: DayNotifyService,
    private readonly config: ConfigService,
  ) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  webhook(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: Record<string, unknown>,
  ) {
    const expected =
      this.config.get<string>('BRIGADE_TELEGRAM_WEBHOOK_SECRET')?.trim() ?? '';
    const given = Buffer.from(secret ?? '');
    if (
      !expected ||
      given.length !== Buffer.byteLength(expected) ||
      !timingSafeEqual(given, Buffer.from(expected))
    ) {
      throw new ForbiddenException();
    }
    // Telegram wants a quick answer: the press is handled after it
    void this.notify
      .handleUpdate(update ?? {})
      .catch((e: Error) =>
        this.logger.error(`Telegram update failed: ${e.message}`),
      );
    return { ok: true };
  }
}
