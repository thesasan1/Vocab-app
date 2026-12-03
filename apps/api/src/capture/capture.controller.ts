import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  applyCollectionSuggestionSchema,
  type ApplyCollectionSuggestionInput,
  approveInboxItemSchema,
  batchInboxSchema,
  captureTextSchema,
  createInboxDraftSchema,
  type CreateInboxDraftInput,
  listInboxQuerySchema,
  updateInboxItemSchema,
  type CaptureTextInput,
  type ListInboxQuery,
  type UpdateInboxItemInput,
} from '@vocab/shared';
import type { Response } from 'express';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CaptureService } from './capture.service';
import { InboxService } from './inbox.service';

@ApiTags('capture')
@ApiBearerAuth()
@Controller('capture')
export class CaptureController {
  constructor(private readonly capture: CaptureService) {}

  /** Paste text to capture. 202 while it is read; 200 with `reused` for the same text again. */
  @Post()
  async submit(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(captureTextSchema)) body: CaptureTextInput, @Res({ passthrough: true }) res: Response) {
    const r = await this.capture.submit(u.userId, body);
    res.status(r.reused ? 200 : r.capture.status === 'processing' ? 202 : 201);
    return r;
  }

  @Get()
  recent(@CurrentUser() u: AuthContext) {
    return this.capture.recent(u.userId);
  }

  @Get(':id')
  get(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.capture.get(u.userId, id);
  }

  @Post(':id/retry')
  @HttpCode(202)
  retry(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.capture.retry(u.userId, id);
  }

  /** File the capture's pending items into collections; `create` also makes the suggested new ones (D-056). */
  @Post(':id/collections')
  @HttpCode(200)
  applyCollections(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodValidationPipe(applyCollectionSuggestionSchema)) body: ApplyCollectionSuggestionInput) {
    return this.capture.applySuggestion(u.userId, id, body);
  }
}

@ApiTags('inbox')
@ApiBearerAuth()
@Controller('inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  list(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(listInboxQuerySchema)) q: ListInboxQuery) {
    return this.inbox.list(u.userId, q);
  }

  /** Quick Add "save for later". */
  @Post()
  createDraft(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(createInboxDraftSchema)) b: CreateInboxDraftInput) {
    return this.inbox.createDraft(u.userId, b);
  }

  @Post('approve')
  @HttpCode(200)
  approveMany(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(batchInboxSchema)) b: { ids: string[] }) {
    return this.inbox.approveMany(u.userId, b.ids);
  }

  @Post('reject')
  @HttpCode(200)
  rejectMany(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(batchInboxSchema)) b: { ids: string[] }) {
    return this.inbox.rejectMany(u.userId, b.ids);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodValidationPipe(updateInboxItemSchema)) b: UpdateInboxItemInput) {
    return this.inbox.update(u.userId, id, b);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodValidationPipe(approveInboxItemSchema.optional().transform((v) => v ?? { addToExisting: false }))) b: { addToExisting: boolean }) {
    return this.inbox.approve(u.userId, id, b);
  }

  @Post(':id/regenerate')
  @HttpCode(200)
  regenerate(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.inbox.regenerate(u.userId, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.inbox.reject(u.userId, id);
  }
}
