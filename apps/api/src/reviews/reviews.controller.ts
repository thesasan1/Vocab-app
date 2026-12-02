import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  idempotencyKeySchema,
  learningScopeSchema,
  type LearningScope,
  listEntriesQuerySchema,
  masteryEvidenceSchema,
  reviewHistoryQuerySchema,
  submitReviewSchema,
  type ListEntriesQuery,
  type MasteryEvidenceBody,
  type ReviewHistoryQuery,
  type SubmitReviewBody,
} from '@vocab/shared';
import { z } from 'zod';
import { NotificationsService } from '../notifications/notifications.service';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { LearningService } from '../learning/learning.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { ReviewsService } from './reviews.service';

// An empty body (older clients) means the whole queue.
const sessionBody = z.preprocess((v) => v ?? {}, z.object({ scope: learningScopeSchema.optional() }).strict());

@ApiTags('reviews')
@ApiBearerAuth()
@Controller('reviews')
export class ReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly learning: LearningService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Today's due queue, optionally narrowed to a scope (collections, categories, focus). */
  @Get('today')
  today(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(learningScopeSchema)) scope: LearningScope) {
    return this.reviews.today(u.userId, new Date(), scope);
  }

  @Get('overdue')
  overdue(@CurrentUser() u: AuthContext) {
    return this.reviews.overdue(u.userId);
  }

  @Get('history')
  history(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(reviewHistoryQuerySchema)) q: ReviewHistoryQuery) {
    return this.reviews.history(u.userId, q);
  }

  /** Starts today's session for a scope (the whole queue by default), or resumes the open one. */
  @Post('sessions')
  @HttpCode(200)
  startSession(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(sessionBody)) body: { scope?: LearningScope }) {
    return this.reviews.startOrResume(u.userId, new Date(), body.scope);
  }

  @Get('sessions/:id')
  session(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.reviews.session(u.userId, id);
  }

  @Post('sessions/:id/pause')
  @HttpCode(200)
  pause(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.reviews.pause(u.userId, id);
  }

  /**
   * Records an outcome for the entry's pending review. Requires an
   * `Idempotency-Key` header: a retry with the same key returns the original
   * result and never records a second attempt.
   */
  @Post(':entryId/attempt')
  @HttpCode(200)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async attempt(
    @CurrentUser() u: AuthContext,
    @Param('entryId', new ParseUUIDPipe()) entryId: string,
    @Headers('idempotency-key') rawKey: string | undefined,
    @Body(new ZodValidationPipe(submitReviewSchema)) body: SubmitReviewBody,
  ) {
    const idempotencyKey = idempotencyKeySchema.parse(rawKey ?? '');
    const result = await this.learning.submitReview({ userId: u.userId, entryId, outcome: body.outcome, sessionId: body.sessionId ?? null, idempotencyKey });
    await this.notifications.checkMilestones(u.userId);
    return result;
  }
}

@ApiTags('archive')
@ApiBearerAuth()
@Controller('archive')
export class ArchiveController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly learning: LearningService,
    private readonly vocabulary: VocabularyService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The Archive collection: the notebook list restricted to archived entries. */
  @Get()
  list(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(listEntriesQuerySchema.omit({ collection: true }))) q: Omit<ListEntriesQuery, 'collection'>) {
    return this.vocabulary.list(u.userId, { ...q, collection: 'archive' });
  }

  @Get('due')
  due(@CurrentUser() u: AuthContext) {
    return this.reviews.archiveDue(u.userId);
  }

  /** Moves a completed active-cycle entry to the Archive after the mastery check (§9). */
  @Post(':id/confirm-mastery')
  @HttpCode(200)
  async confirmMastery(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodValidationPipe(masteryEvidenceSchema)) evidence: MasteryEvidenceBody) {
    await this.learning.confirmMastery({ userId: u.userId, entryId: id, evidence });
    await this.notifications.checkMilestones(u.userId);
    return this.vocabulary.get(u.userId, id);
  }

  @Get(':id/history')
  history(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.vocabulary.history(u.userId, id);
  }
}
