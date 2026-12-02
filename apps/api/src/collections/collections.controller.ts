import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  collectionEntriesSchema,
  createCollectionSchema,
  createOccurrenceSchema,
  reorderCollectionsSchema,
  setEntryCollectionsSchema,
  updateCollectionSchema,
  type CollectionEntriesInput,
  type CreateCollectionInput,
  type CreateOccurrenceInput,
  type ReorderCollectionsInput,
  type SetEntryCollectionsInput,
  type UpdateCollectionInput,
} from '@vocab/shared';
import { z } from 'zod';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CollectionsService } from './collections.service';

const listQuery = z.object({ archived: z.enum(['include', 'exclude']).default('exclude') }).strict();
const uuid = new ParseUUIDPipe();

@ApiTags('collections')
@ApiBearerAuth()
@Controller()
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get('collections')
  list(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(listQuery)) q: { archived: 'include' | 'exclude' }) {
    return this.collections.list(u.userId, q.archived === 'include');
  }

  @Post('collections')
  create(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(createCollectionSchema)) body: CreateCollectionInput) {
    return this.collections.create(u.userId, body);
  }

  @Post('collections/reorder')
  @HttpCode(200)
  reorder(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(reorderCollectionsSchema)) body: ReorderCollectionsInput) {
    return this.collections.reorder(u.userId, body.parentId, body.orderedIds);
  }

  @Get('collections/:id')
  get(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string) {
    return this.collections.get(u.userId, id);
  }

  @Patch('collections/:id')
  update(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string, @Body(new ZodValidationPipe(updateCollectionSchema)) body: UpdateCollectionInput) {
    return this.collections.update(u.userId, id, body);
  }

  @Post('collections/:id/archive')
  @HttpCode(200)
  archive(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string) {
    return this.collections.setArchived(u.userId, id, true);
  }

  @Post('collections/:id/restore')
  @HttpCode(200)
  restore(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string) {
    return this.collections.setArchived(u.userId, id, false);
  }

  @Delete('collections/:id')
  remove(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string) {
    return this.collections.remove(u.userId, id);
  }

  @Post('collections/:id/entries')
  @HttpCode(200)
  addEntries(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string, @Body(new ZodValidationPipe(collectionEntriesSchema)) body: CollectionEntriesInput) {
    return this.collections.addEntries(u.userId, id, body.entryIds);
  }

  @Post('collections/:id/entries/remove')
  @HttpCode(200)
  removeEntries(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string, @Body(new ZodValidationPipe(collectionEntriesSchema)) body: CollectionEntriesInput) {
    return this.collections.removeEntries(u.userId, id, body.entryIds);
  }

  @Get('vocabulary/:id/collections')
  entryCollections(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string) {
    return this.collections.entryCollections(u.userId, id);
  }

  @Put('vocabulary/:id/collections')
  setEntryCollections(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string, @Body(new ZodValidationPipe(setEntryCollectionsSchema)) body: SetEntryCollectionsInput) {
    return this.collections.setEntryCollections(u.userId, id, body.collectionIds);
  }

  @Get('vocabulary/:id/occurrences')
  occurrences(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string) {
    return this.collections.listOccurrences(u.userId, id);
  }

  @Post('vocabulary/:id/occurrences')
  addOccurrence(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string, @Body(new ZodValidationPipe(createOccurrenceSchema)) body: CreateOccurrenceInput) {
    return this.collections.addOccurrence(u.userId, id, body);
  }

  @Delete('vocabulary/:id/occurrences/:occurrenceId')
  @HttpCode(204)
  async removeOccurrence(@CurrentUser() u: AuthContext, @Param('id', uuid) id: string, @Param('occurrenceId', uuid) occurrenceId: string) {
    await this.collections.removeOccurrence(u.userId, id, occurrenceId);
  }

  @Get('sources')
  sources(@CurrentUser() u: AuthContext) {
    return this.collections.sources(u.userId);
  }
}
