import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GoogleSheetsModule } from '../google-sheets/google-sheets.module';
import { BrigadeAuthController, BrigadeController } from './brigade.controller';
import { BrigadeTelegramController } from './brigade-telegram.controller';
import { BrigadeAuthService } from './brigade-auth.service';
import { CrewService } from './crew.service';
import { DayFormService } from './day-form.service';
import { DayNotifyService } from './day-notify.service';
import { DaySubmitService } from './day-submit.service';
import { StbrSheetsService } from './stbr-sheets.service';
import { HoursReportService } from './hours-report.service';
import { PulpitService } from './pulpit.service';
import { TelegramCodeSender } from './telegram-code.sender';
import { TmaBrigadeClient } from './tma/tma-brigade.client';
import { WorkLogService } from './work-log.service';

/**
 * Brigade app (foremen's work log). Foremen, crews and absences come from TMA (mock for now);
 * Sign-in by phone + Telegram code; projects, work types and surcharges from ERP.
 * «Zapisz» writes the day to ERP (work_hours, daily_reports), to the ST_BR Google sheets
 * and asks the responsible people to confirm the works in Telegram.
 */
@Module({
  imports: [AuthModule, GoogleSheetsModule],
  controllers: [BrigadeAuthController, BrigadeController, BrigadeTelegramController],
  providers: [
    BrigadeAuthService,
    TmaBrigadeClient,
    TelegramCodeSender,
    CrewService,
    PulpitService,
    WorkLogService,
    HoursReportService,
    DayFormService,
    DaySubmitService,
    StbrSheetsService,
    DayNotifyService,
  ],
})
export class BrigadeModule {}
