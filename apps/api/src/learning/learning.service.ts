import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  applyReview,
  buildDailyQueue,
  confirmMastery as engineConfirmMastery,
  startInitialCycle as engineStartInitialCycle,
  toLocalDate,
  type DailyQueue,
  type EngineEvent,
  type MasteryEvidence,
  type NextReview,
  type NewCycle,
  type ReviewOutcome,
} from '@vocab/learning-engine';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  cycleFromDb,
  cycleKindToDb,
  cycleStatusToDb,
  entryStatusFromDb,
  entryStatusToDb,
  eventTypeToDb,
  fromDbDate,
  outcomeToDb,
  pendingFromDb,
  reasonToDb,
  reviewKindToDb,
  toDbDate,
} from './mappers';

type Tx = Prisma.TransactionClient;

export interface SubmitReviewInput {
  userId: string;
  entryId: string;
  outcome: ReviewOutcome;
  idempotencyKey: string;
  sessionId?: string | null;
  /** Server time. Injected for tests; defaults to now. Never taken from the client. */
  now?: Date;
}

export interface ReviewResult {
  attemptId: string;
  entryId: string;
  outcome: ReviewOutcome;
  entryStatus: string;
  nextReview: { stage: number; kind: string; dueOn: string; cycleKind: string } | null;
  masteryEligible: boolean;
  recoveryStarted: boolean;
}

export class ConcurrentModificationError extends ConflictException {
  constructor() {
    super({ code: 'CONCURRENT_MODIFICATION', message: 'The entry changed while the review was being saved. Reload and try again.' });
  }
}

/**
 * Persists learning-engine transitions. Every operation runs in a single
 * transaction and guards the entry with optimistic concurrency (`version`),
 * so a review is either fully recorded (attempt, cycle, schedule, events,
 * status) or not at all. History rows are only ever inserted.
 */
@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService) {}

  async timezoneFor(userId: string, tx: Tx = this.prisma): Promise<string> {
    const s = await tx.userSettings.findUnique({ where: { userId }, select: { timezone: true } });
    return s?.timezone ?? 'UTC';
  }

  /**
   * Start the first learning cycle for a freshly created entry. Must be called
   * inside the transaction that creates the entry.
   */
  async startInitialCycle(tx: Tx, params: { userId: string; entryId: string; createdAt: Date; timezone: string }): Promise<void> {
    const r = engineStartInitialCycle({ createdAt: params.createdAt, timezone: params.timezone });
    const cycleId = await this.insertCycle(tx, params.userId, params.entryId, r.cycle, params.timezone);
    await this.replaceSchedule(tx, params.userId, params.entryId, cycleId, r.firstReview);
    await tx.entryEvent.create({
      data: { userId: params.userId, entryId: params.entryId, type: 'ENTRY_CREATED', data: {}, occurredAt: params.createdAt },
    });
    await this.insertEvents(tx, params.userId, params.entryId, r.events, { current: null, new: cycleId }, null, params.createdAt);
  }

  async submitReview(input: SubmitReviewInput): Promise<ReviewResult> {
    const now = input.now ?? new Date();
    const requestHash = hash({ entryId: input.entryId, outcome: input.outcome, sessionId: input.sessionId ?? null });

    const cached = await this.readIdempotent<ReviewResult>(input.userId, input.idempotencyKey, requestHash);
    if (cached) return cached;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const entry = await tx.vocabularyEntry.findFirst({
          where: { id: input.entryId, userId: input.userId, deletedAt: null },
          include: { schedule: { include: { cycle: true } } },
        });
        if (!entry) throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });
        if (!entry.schedule) throw new ConflictException({ code: 'NO_PENDING_REVIEW', message: 'This entry has no pending review' });
        if (input.sessionId) {
          const session = await tx.reviewSession.findFirst({ where: { id: input.sessionId, userId: input.userId } });
          if (!session) throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Review session not found' });
          if (session.completedAt) throw new ConflictException({ code: 'SESSION_COMPLETED', message: 'This review session is already complete' });
        }

        const timezone = await this.timezoneFor(input.userId, tx);
        const activeCycleCount = await tx.learningCycle.count({ where: { entryId: entry.id, kind: 'ACTIVE' } });
        const cycle = entry.schedule.cycle;
        const t = applyReview({
          entryStatus: entryStatusFromDb(entry.status),
          cycle: cycleFromDb(cycle),
          pending: pendingFromDb(entry.schedule),
          outcome: input.outcome,
          reviewedAt: now,
          timezone,
          activeCycleCount,
        });

        await this.bumpVersion(tx, entry.id, entry.version, {
          status: entryStatusToDb(t.entryStatus),
          ...(t.masteryEligibleOn ? { masteryEligibleAt: now } : {}),
        });

        await tx.learningCycle.update({
          where: { id: cycle.id },
          data: {
            status: cycleStatusToDb(t.cycleUpdate.status),
            completedStages: t.cycleUpdate.completedStages,
            closedOn: t.cycleUpdate.closedOn ? toDbDate(t.cycleUpdate.closedOn) : null,
          },
        });

        const attempt = await tx.reviewAttempt.create({
          data: {
            userId: input.userId,
            entryId: entry.id,
            cycleId: cycle.id,
            sessionId: input.sessionId ?? null,
            stage: t.attempt.stage,
            kind: reviewKindToDb(t.attempt.reviewKind),
            outcome: outcomeToDb(t.attempt.outcome),
            targetOn: toDbDate(t.attempt.targetOn),
            dueOn: toDbDate(t.attempt.dueOn),
            reviewedOn: toDbDate(t.attempt.reviewedOn),
            reviewedAt: now,
            daysOverdue: t.attempt.daysOverdue,
            idempotencyKey: input.idempotencyKey,
          },
        });

        const newCycleId = t.newCycle ? await this.insertCycle(tx, input.userId, entry.id, t.newCycle, timezone) : null;
        await tx.reviewSchedule.deleteMany({ where: { entryId: entry.id } });
        if (t.nextReview) {
          const targetCycle = t.nextReview.cycle === 'new' ? newCycleId! : cycle.id;
          await this.replaceSchedule(tx, input.userId, entry.id, targetCycle, t.nextReview, false);
        }
        await this.insertEvents(tx, input.userId, entry.id, t.events, { current: cycle.id, new: newCycleId }, attempt.id, now);
        if (input.sessionId) await this.advanceSession(tx, input.sessionId, now);

        const nextCycleKind = t.newCycle ? t.newCycle.kind : cycleFromDb(cycle).kind;
        const result: ReviewResult = {
          attemptId: attempt.id,
          entryId: entry.id,
          outcome: input.outcome,
          entryStatus: t.entryStatus,
          nextReview: t.nextReview
            ? { stage: t.nextReview.stage, kind: t.nextReview.kind, dueOn: t.nextReview.dueOn, cycleKind: nextCycleKind }
            : null,
          masteryEligible: t.masteryEligibleOn !== null,
          recoveryStarted: t.newCycle !== null,
        };
        await tx.idempotencyKey.create({
          data: { userId: input.userId, key: input.idempotencyKey, requestHash, responseJson: result as unknown as Prisma.InputJsonValue },
        });
        return result;
      });
    } catch (err) {
      // A concurrent duplicate committed first: answer with its stored result.
      if (isUniqueViolation(err)) {
        const replay = await this.readIdempotent<ReviewResult>(input.userId, input.idempotencyKey, requestHash);
        if (replay) return replay;
        throw new ConcurrentModificationError();
      }
      throw err;
    }
  }

  async confirmMastery(params: { userId: string; entryId: string; evidence: MasteryEvidence; now?: Date }) {
    const now = params.now ?? new Date();
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.vocabularyEntry.findFirst({ where: { id: params.entryId, userId: params.userId, deletedAt: null } });
      if (!entry) throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });
      const lastActive = await tx.learningCycle.findFirst({
        where: { entryId: entry.id, kind: 'ACTIVE' },
        orderBy: { sequence: 'desc' },
      });
      if (!lastActive) throw new ConflictException({ code: 'NO_ACTIVE_CYCLE', message: 'Entry has no learning cycle' });
      const timezone = await this.timezoneFor(params.userId, tx);
      const archiveCycleCount = await tx.learningCycle.count({ where: { entryId: entry.id, kind: 'ARCHIVE' } });
      const r = engineConfirmMastery({
        entryStatus: entryStatusFromDb(entry.status),
        completedActiveCycle: cycleFromDb(lastActive),
        evidence: params.evidence,
        confirmedAt: now,
        timezone,
        archiveCycleCount,
      });
      await this.bumpVersion(tx, entry.id, entry.version, { status: entryStatusToDb(r.entryStatus) });
      const cycleId = await this.insertCycle(tx, params.userId, entry.id, r.newCycle, timezone, {
        masteryConfirmedAt: now,
        masteryEvidence: params.evidence as unknown as Prisma.InputJsonValue,
      });
      await this.replaceSchedule(tx, params.userId, entry.id, cycleId, r.firstReview);
      await this.insertEvents(tx, params.userId, entry.id, r.events, { current: lastActive.id, new: cycleId }, null, now);
      return { entryId: entry.id, entryStatus: r.entryStatus, archiveCycle: r.newCycle.sequence, firstReviewOn: r.firstReview.dueOn };
    });
  }

  async dailyQueue(userId: string, now: Date = new Date()): Promise<DailyQueue> {
    const timezone = await this.timezoneFor(userId);
    const today = toLocalDate(now, timezone);
    const schedules = await this.prisma.reviewSchedule.findMany({
      where: { userId, dueOn: { lte: toDbDate(today) }, entry: { deletedAt: null } },
      include: { cycle: { select: { kind: true, isRecovery: true } } },
    });
    return buildDailyQueue(
      schedules.map((s) => ({
        entryId: s.entryId,
        cycleKind: s.cycle.kind === 'ARCHIVE' ? 'archive' : 'active',
        isRecoveryCycle: s.cycle.isRecovery,
        pending: pendingFromDb(s),
      })),
      today,
    );
  }

  /** Complete chronological history of an entry (AGENTS.md §11.3). */
  async history(userId: string, entryId: string) {
    const entry = await this.prisma.vocabularyEntry.findFirst({ where: { id: entryId, userId }, select: { id: true, term: true, status: true } });
    if (!entry) throw new NotFoundException('Entry not found');
    const [cycles, attempts, events] = await Promise.all([
      this.prisma.learningCycle.findMany({ where: { entryId }, orderBy: [{ createdAt: 'asc' }] }),
      this.prisma.reviewAttempt.findMany({ where: { entryId }, orderBy: { reviewedAt: 'asc' } }),
      this.prisma.entryEvent.findMany({ where: { entryId }, orderBy: [{ occurredAt: 'asc' }, { seq: 'asc' }] }),
    ]);
    return {
      entry,
      cycles: cycles.map((c) => ({ ...cycleFromDb(c), closedOn: c.closedOn ? fromDbDate(c.closedOn) : null })),
      attempts: attempts.map((a) => ({
        id: a.id,
        cycleId: a.cycleId,
        stage: a.stage,
        kind: a.kind.toLowerCase(),
        outcome: a.outcome.toLowerCase(),
        targetOn: fromDbDate(a.targetOn),
        dueOn: fromDbDate(a.dueOn),
        reviewedOn: fromDbDate(a.reviewedOn),
        reviewedAt: a.reviewedAt.toISOString(),
        daysOverdue: a.daysOverdue,
      })),
      events: events.map((e) => ({ id: e.id, type: e.type.toLowerCase(), cycleId: e.cycleId, attemptId: e.attemptId, data: e.data, occurredAt: e.occurredAt.toISOString() })),
    };
  }

  // ───────────────────────── internals ─────────────────────────

  private async bumpVersion(tx: Tx, entryId: string, version: number, data: Prisma.VocabularyEntryUpdateManyMutationInput) {
    const res = await tx.vocabularyEntry.updateMany({ where: { id: entryId, version }, data: { ...data, version: { increment: 1 } } });
    if (res.count !== 1) throw new ConcurrentModificationError();
  }

  private async insertCycle(
    tx: Tx,
    userId: string,
    entryId: string,
    c: NewCycle,
    timezone: string,
    extra: Partial<Prisma.LearningCycleUncheckedCreateInput> = {},
  ): Promise<string> {
    const row = await tx.learningCycle.create({
      data: {
        userId,
        entryId,
        kind: cycleKindToDb(c.kind),
        sequence: c.sequence,
        isRecovery: c.isRecovery,
        reason: reasonToDb(c.reason),
        startedOn: toDbDate(c.startedOn),
        timezone,
        ...extra,
      },
      select: { id: true },
    });
    return row.id;
  }

  private async replaceSchedule(tx: Tx, userId: string, entryId: string, cycleId: string, r: NextReview, clear = true) {
    if (clear) await tx.reviewSchedule.deleteMany({ where: { entryId } });
    await tx.reviewSchedule.create({
      data: { userId, entryId, cycleId, stage: r.stage, kind: reviewKindToDb(r.kind), targetOn: toDbDate(r.targetOn), dueOn: toDbDate(r.dueOn) },
    });
  }

  private async insertEvents(
    tx: Tx,
    userId: string,
    entryId: string,
    events: EngineEvent[],
    cycles: { current: string | null; new: string | null },
    attemptId: string | null,
    at: Date,
  ) {
    if (events.length === 0) return;
    // Preserve order within one transition with millisecond offsets.
    await tx.entryEvent.createMany({
      data: events.map((e, i) => ({
        userId,
        entryId,
        cycleId: cycles[e.cycle],
        attemptId: e.type === 'review_recorded' ? attemptId : null,
        type: eventTypeToDb(e.type),
        data: e.data as Prisma.InputJsonValue,
        occurredAt: new Date(at.getTime() + i),
      })),
    });
  }

  /**
   * Session progress = distinct snapshot entries answered in this session. The
   * session completes when every snapshot entry was answered or is no longer due.
   */
  private async advanceSession(tx: Tx, sessionId: string, now: Date) {
    const session = await tx.reviewSession.findUniqueOrThrow({ where: { id: sessionId } });
    const answered = await tx.reviewAttempt.findMany({ where: { sessionId }, distinct: ['entryId'], select: { entryId: true } });
    const done = new Set(answered.map((a) => a.entryId));
    const stillDue = await tx.reviewSchedule.count({
      where: { entryId: { in: session.entryIds.filter((id) => !done.has(id)) }, dueOn: { lte: session.forDate }, entry: { deletedAt: null } },
    });
    await tx.reviewSession.update({
      where: { id: sessionId },
      data: { position: done.size, pausedAt: null, ...(stillDue === 0 ? { completedAt: now } : {}) },
    });
  }

  private async readIdempotent<T>(userId: string, key: string, requestHash: string): Promise<T | null> {
    const row = await this.prisma.idempotencyKey.findUnique({ where: { userId_key: { userId, key } } });
    if (!row) return null;
    if (row.requestHash !== requestHash) {
      throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REUSED', message: 'This idempotency key was used for a different request' });
    }
    return row.responseJson as T;
  }
}

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}
