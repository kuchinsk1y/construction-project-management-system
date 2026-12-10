import { HttpModule } from '@nestjs/axios';
import { Global, Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { GoogleSheetsController } from './google-sheets.controller';
import { GoogleSheetsService } from './google-sheets.service';
import { SheetsSyncService } from './sheets-sync.service';
import { SyncErrorsService } from './sync-errors.service';

@Global()
@Module({
  imports: [HttpModule, MailModule],
  controllers: [GoogleSheetsController],
  providers: [GoogleSheetsService, SyncErrorsService, SheetsSyncService],
  exports: [GoogleSheetsService, SyncErrorsService, SheetsSyncService],
})
export class GoogleSheetsModule {}
