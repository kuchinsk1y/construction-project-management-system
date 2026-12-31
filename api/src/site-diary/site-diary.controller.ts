import {
  Body,
  Controller,
  StreamableFile,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../auth/access';
import {
  AnswerChecklistItemDto,
  ChecklistQuestionDto,
  DiaryDeliveryDto,
  DiaryDocumentDto,
  DiaryEntryDto,
  DiaryMaterialDto,
  ImportQuestionsDto,
  RenameSectionDto,
  ReorderDto,
  ResolveEntryDto,
  RewordQuestionDto,
} from './site-diary.dto';
import { diaryToDocx } from './site-diary-export';
import {
  DIARY_EDITORS,
  DIARY_MANAGERS,
  SiteDiaryService,
} from './site-diary.service';

/**
 * Construction diary of a project (tab «Dziennik»): check list, documents, material deliveries, entries.
 * Any staff member reads it; the project manager and the operational director write it.
 * The questions of the check list are edited only by the operational director (and admin); the project manager answers them.
 */
@Controller('projects/:projectId/diary')
export class SiteDiaryController {
  constructor(private readonly diary: SiteDiaryService) {}

  @Get()
  get(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.get(projectId, user);
  }

  /** The diary as a Word file, in the layout of the paper «Dziennik budowy» + «Check lista» */
  @Get('export')
  async export(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const diary = await this.diary.get(projectId, user);
    const buffer = await diaryToDocx(diary);
    const safeName = diary.project.name.replace(/[\\/:*?"<>|]+/g, ' ').trim();
    const fileName = `Dziennik budowy - ${safeName}.docx`;
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    });
  }

  // Check list (each project has its own)

  @Patch('checklist/:itemId')
  @Roles(...DIARY_EDITORS)
  answer(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: AnswerChecklistItemDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.answer(projectId, itemId, dto, user);
  }

  @Post('checklist')
  @Roles(...DIARY_MANAGERS)
  addQuestion(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: ChecklistQuestionDto,
  ) {
    return this.diary.addQuestion(projectId, dto);
  }

  @Put('checklist/order')
  @Roles(...DIARY_MANAGERS)
  reorder(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: ReorderDto,
  ) {
    return this.diary.reorderQuestions(projectId, dto.ids);
  }

  @Put('checklist/section')
  @Roles(...DIARY_MANAGERS)
  renameSection(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: RenameSectionDto,
  ) {
    return this.diary.renameSection(projectId, dto.from, dto.to);
  }

  /** Questions to copy: other projects' lists and the standard list */
  @Get('checklist/sources')
  @Roles(...DIARY_MANAGERS)
  importSources(@Param('projectId', ParseUUIDPipe) projectId: string) {
    return this.diary.importSources(projectId);
  }

  @Post('checklist/import')
  @Roles(...DIARY_MANAGERS)
  importQuestions(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: ImportQuestionsDto,
  ) {
    return this.diary.importQuestions(projectId, {
      fromProjectId: dto.fromProjectId,
    });
  }

  /** This project's list becomes the standard for new projects */
  @Post('checklist/standard')
  @Roles(...DIARY_MANAGERS)
  saveAsStandard(@Param('projectId', ParseUUIDPipe) projectId: string) {
    return this.diary.saveAsStandard(projectId);
  }

  @Put('checklist/:itemId/text')
  @Roles(...DIARY_MANAGERS)
  reword(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: RewordQuestionDto,
  ) {
    return this.diary.rewordQuestion(projectId, itemId, dto.text);
  }

  @Delete('checklist/:itemId')
  @Roles(...DIARY_MANAGERS)
  removeQuestion(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.diary.removeQuestion(projectId, itemId);
  }

  // Documents

  @Post('documents')
  @Roles(...DIARY_EDITORS)
  addDocument(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: DiaryDocumentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.addDocument(projectId, dto, user);
  }

  @Put('documents/:id')
  @Roles(...DIARY_EDITORS)
  updateDocument(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DiaryDocumentDto,
  ) {
    return this.diary.updateDocument(projectId, id, dto);
  }

  @Delete('documents/:id')
  @Roles(...DIARY_EDITORS)
  removeDocument(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.diary.removeDocument(projectId, id);
  }

  // Materials and deliveries

  @Post('materials')
  @Roles(...DIARY_EDITORS)
  addMaterial(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: DiaryMaterialDto,
  ) {
    return this.diary.addMaterial(projectId, dto);
  }

  @Put('materials/:id')
  @Roles(...DIARY_EDITORS)
  updateMaterial(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DiaryMaterialDto,
  ) {
    return this.diary.updateMaterial(projectId, id, dto);
  }

  @Delete('materials/:id')
  @Roles(...DIARY_EDITORS)
  removeMaterial(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.diary.removeMaterial(projectId, id);
  }

  @Post('materials/:id/deliveries')
  @Roles(...DIARY_EDITORS)
  addDelivery(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DiaryDeliveryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.addDelivery(projectId, id, dto, user);
  }

  @Delete('deliveries/:id')
  @Roles(...DIARY_EDITORS)
  removeDelivery(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.diary.removeDelivery(projectId, id);
  }

  // Entries

  @Post('entries')
  @Roles(...DIARY_EDITORS)
  addEntry(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: DiaryEntryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.addEntry(projectId, dto, user);
  }

  @Put('entries/:id')
  @Roles(...DIARY_EDITORS)
  updateEntry(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DiaryEntryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.updateEntry(projectId, id, dto, user);
  }

  /** A problem is solved (or opened again) */
  @Patch('entries/:id/resolve')
  @Roles(...DIARY_EDITORS)
  resolveEntry(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveEntryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.resolveEntry(projectId, id, dto.resolved, user);
  }

  @Delete('entries/:id')
  @Roles(...DIARY_EDITORS)
  removeEntry(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diary.removeEntry(projectId, id, user);
  }
}

/** Menu «Budowy» of the operational director: all sites at a glance */
@Controller('site-diary')
@Roles(...DIARY_MANAGERS)
export class SiteDiaryAdminController {
  constructor(private readonly diary: SiteDiaryService) {}

  @Get('overview')
  overview() {
    return this.diary.overview();
  }

  /** Block «Check lista» of the new project form */
  @Get('checklists')
  checklists() {
    return this.diary.checklistChoices();
  }
}
