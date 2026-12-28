import { Module } from '@nestjs/common';
import {
  SiteDiaryAdminController,
  SiteDiaryController,
} from './site-diary.controller';
import { SiteDiaryService } from './site-diary.service';

/** Construction diary of the projects (check list, documents, deliveries, entries) and the director's overview */
@Module({
  controllers: [SiteDiaryController, SiteDiaryAdminController],
  providers: [SiteDiaryService],
})
export class SiteDiaryModule {}
