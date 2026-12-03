import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { createEntrySchema, duplicateCheckSchema, mergeEntriesSchema, type DuplicateCheckInput, type MergeEntriesInput, listEntriesQuerySchema, updateEntrySchema, type CreateEntryInput, type ListEntriesQuery, type UpdateEntryInput } from '@vocab/shared';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { NotificationsService } from '../notifications/notifications.service';
import { DuplicatesService } from './duplicates.service';
import { VocabularyService } from './vocabulary.service';

@ApiTags('vocabulary')
@ApiBearerAuth()
@Controller()
export class VocabularyController {
  constructor(
    private readonly vocabulary: VocabularyService,
    private readonly notifications: NotificationsService,
    private readonly duplicates: DuplicatesService,
  ) {}

  /** Layered duplicate check before saving (D-054). Advice only; `ai: true` uses one AI request. */
  @Post('vocabulary/duplicates')
  @HttpCode(200)
  async checkDuplicates(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(duplicateCheckSchema)) body: DuplicateCheckInput) {
    return { candidates: await this.duplicates.find(u.userId, body) };
  }

  @Get('categories')
  categories() {
    return this.vocabulary.categories();
  }

  @Get('tags')
  tags(@CurrentUser() u: AuthContext) {
    return this.vocabulary.tags(u.userId);
  }

  @Get('vocabulary')
  list(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(listEntriesQuerySchema)) q: ListEntriesQuery) {
    return this.vocabulary.list(u.userId, q);
  }

  @Post('vocabulary')
  async create(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(createEntrySchema)) body: CreateEntryInput) {
    const entry = await this.vocabulary.create(u.userId, body);
    await this.notifications.checkMilestones(u.userId);
    return entry;
  }

  @Get('vocabulary/:id')
  get(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.vocabulary.get(u.userId, id);
  }

  /** Merge another entry into this one (D-055). */
  @Post('vocabulary/:id/merge')
  @HttpCode(200)
  merge(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodValidationPipe(mergeEntriesSchema)) body: MergeEntriesInput) {
    return this.vocabulary.merge(u.userId, id, body.sourceId);
  }

  @Get('vocabulary/:id/history')
  history(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.vocabulary.history(u.userId, id);
  }

  @Patch('vocabulary/:id')
  update(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodValidationPipe(updateEntrySchema)) body: UpdateEntryInput) {
    return this.vocabulary.update(u.userId, id, body);
  }

  @Delete('vocabulary/:id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.vocabulary.remove(u.userId, id);
  }
}
