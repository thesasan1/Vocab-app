import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { countQueue, toLocalDate, type QueueItem } from '@vocab/learning-engine';
import { isWholeScope, scopeKey, type LearningScope, type ReviewHistoryQuery } from '@vocab/shared';
import { CollectionsService } from '../collections/collections.service';
import { LearningService } from '../learning/learning.service';
import { fromDbDate, toDbDate } from '../learning/mappers';
import { PrismaService } from '../prisma/prisma.service';

const sessionNotFound = () => new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Review session not found' });

/**
 * Review workflow on top of LearningService: the daily queue with the card
 * content a reviewer needs, resumable sessions, and review history.
 * The answer is included in each card; clients must keep it hidden until the
 * user asks to reveal it (AGENTS.md §12.5).
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly learning: LearningService,
    private readonly collections: CollectionsService,
  ) {}

  async today(userId: string, now = new Date(), scope?: LearningScope) {
    const queue = await this.learning.dailyQueue(userId, now);
    if (!scope || isWholeScope(scope)) return { today: queue.today, counts: queue.counts, items: await this.cards(userId, queue.items) };
    const items = await this.narrow(userId, queue.items, scope);
    return { today: queue.today, counts: countQueue(items), items: await this.cards(userId, items) };
  }

  /**
   * Narrows the due queue to a scope (D-050): collections (with sub-collections), categories,
   * or a focus. Only ever filters: the schedule, and so every review, stays the entry's own.
   */
  private async narrow(userId: string, items: readonly QueueItem[], scope: LearningScope): Promise<QueueItem[]> {
    let out = [...items];
    if (scope.focus === 'overdue') out = out.filter((i) => i.daysOverdue > 0);
    if (scope.focus === 'archive') out = out.filter((i) => i.cycleKind === 'archive');
    const and: Prisma.VocabularyEntryWhereInput[] = [];
    if (scope.collectionIds?.length) {
      and.push({ OR: await Promise.all(scope.collectionIds.map((id) => this.collections.entryFilter(userId, id, scope.nested))) });
    }
    if (scope.category?.length) and.push({ category: { slug: { in: scope.category } } });
    if (scope.focus === 'difficult') and.push({ status: 'DIFFICULT' });
    if (and.length === 0 || out.length === 0) return out;
    const keep = await this.prisma.vocabularyEntry.findMany({ where: { userId, deletedAt: null, id: { in: out.map((i) => i.entryId) }, AND: and }, select: { id: true } });
    const ids = new Set(keep.map((k) => k.id));
    return out.filter((i) => ids.has(i.entryId));
  }

  async overdue(userId: string, now = new Date()) {
    const queue = await this.learning.dailyQueue(userId, now);
    const items = queue.items.filter((i) => i.daysOverdue > 0);
    return { today: queue.today, count: items.length, items: await this.cards(userId, items) };
  }

  async archiveDue(userId: string, now = new Date()) {
    const queue = await this.learning.dailyQueue(userId, now);
    const items = queue.items.filter((i) => i.cycleKind === 'archive');
    return { today: queue.today, count: items.length, items: await this.cards(userId, items) };
  }

  /**
   * Returns today's open session (resume) or starts one with a snapshot of the
   * current queue. An unfinished session from an earlier day is closed first.
   */
  async startOrResume(userId: string, now = new Date(), scope?: LearningScope) {
    const timezone = await this.learning.timezoneFor(userId);
    const today = toDbDate(toLocalDate(now, timezone));
    const key = scope ? scopeKey(scope) : '';
    const full = await this.learning.dailyQueue(userId, now);
    const queue = { items: key && scope ? await this.narrow(userId, full.items, scope) : full.items };
    const sessionId = await this.prisma.$transaction(async (tx) => {
      // One open session per user per day: serialise concurrent starts.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'review-session:' + userId}))`;
      await tx.reviewSession.updateMany({ where: { userId, completedAt: null, forDate: { lt: today } }, data: { completedAt: now } });
      const open = await tx.reviewSession.findFirst({ where: { userId, completedAt: null, forDate: today, scopeKey: key }, orderBy: { startedAt: 'desc' } });
      if (open) {
        if (open.pausedAt) await tx.reviewSession.update({ where: { id: open.id }, data: { pausedAt: null } });
        return open.id;
      }
      const created = await tx.reviewSession.create({
        data: {
          userId,
          forDate: today,
          scopeKey: key,
          scope: key && scope ? (scope as Prisma.InputJsonObject) : {},
          entryIds: queue.items.map((i) => i.entryId),
          ...(queue.items.length === 0 ? { completedAt: now } : {}),
        },
      });
      return created.id;
    });
    return this.session(userId, sessionId, now);
  }

  async pause(userId: string, id: string, now = new Date()) {
    const r = await this.prisma.reviewSession.updateMany({ where: { id, userId, completedAt: null }, data: { pausedAt: now } });
    if (r.count === 0) await this.assertOpen(userId, id);
    return this.session(userId, id, now);
  }

  /** Progress, the remaining cards in snapshot order, and the completion summary so far. */
  async session(userId: string, id: string, now = new Date()) {
    const s = await this.prisma.reviewSession.findFirst({ where: { id, userId } });
    if (!s) throw sessionNotFound();
    const attempts = await this.prisma.reviewAttempt.findMany({
      where: { sessionId: id },
      select: { entryId: true, outcome: true },
      orderBy: { reviewedAt: 'asc' },
    });
    const answered = new Set(attempts.map((a) => a.entryId));

    let remaining: Awaited<ReturnType<ReviewsService['cards']>> = [];
    if (!s.completedAt) {
      const queue = await this.learning.dailyQueue(userId, now);
      const due = new Map(queue.items.map((i) => [i.entryId, i]));
      const pending = s.entryIds.filter((eid) => !answered.has(eid) && due.has(eid)).map((eid) => due.get(eid)!);
      remaining = await this.cards(userId, pending);
    }

    const outcomes = { remembered: 0, difficult: 0, forgotten: 0 };
    for (const a of attempts) outcomes[a.outcome.toLowerCase() as keyof typeof outcomes]++;
    return {
      id: s.id,
      forDate: fromDbDate(s.forDate),
      status: s.completedAt ? 'completed' : s.pausedAt ? 'paused' : 'in_progress',
      scope: s.scope,
      startedAt: s.startedAt.toISOString(),
      completedAt: s.completedAt?.toISOString() ?? null,
      progress: { total: s.entryIds.length, answered: answered.size, remaining: remaining.length },
      summary: { attempts: attempts.length, ...outcomes },
      remaining,
    };
  }

  async history(userId: string, q: ReviewHistoryQuery) {
    let cursor: string | undefined;
    if (q.cursor) {
      cursor = Buffer.from(q.cursor, 'base64url').toString();
      const ok = /^[0-9a-f-]{36}$/i.test(cursor) && (await this.prisma.reviewAttempt.count({ where: { id: cursor, userId } })) > 0;
      if (!ok) throw new BadRequestException({ code: 'INVALID_CURSOR', message: 'Invalid cursor' });
    }
    const where: Prisma.ReviewAttemptWhereInput = {
      userId,
      entry: { deletedAt: null },
      ...(q.entryId ? { entryId: q.entryId } : {}),
      ...(q.outcome ? { outcome: q.outcome.toUpperCase() as Prisma.ReviewAttemptWhereInput['outcome'] } : {}),
    };
    const rows = await this.prisma.reviewAttempt.findMany({
      where,
      include: { entry: { select: { term: true, category: { select: { slug: true } } } }, cycle: { select: { kind: true, sequence: true, isRecovery: true } } },
      orderBy: [{ reviewedAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, q.limit);
    return {
      items: page.map((a) => ({
        id: a.id,
        entryId: a.entryId,
        term: a.entry.term,
        category: a.entry.category.slug,
        outcome: a.outcome.toLowerCase(),
        stage: a.stage,
        kind: a.kind.toLowerCase(),
        cycle: { kind: a.cycle.kind.toLowerCase(), sequence: a.cycle.sequence, isRecovery: a.cycle.isRecovery },
        dueOn: fromDbDate(a.dueOn),
        reviewedOn: fromDbDate(a.reviewedOn),
        reviewedAt: a.reviewedAt.toISOString(),
        daysOverdue: a.daysOverdue,
        sessionId: a.sessionId,
      })),
      nextCursor: rows.length > q.limit ? Buffer.from(page[page.length - 1]!.id).toString('base64url') : null,
    };
  }

  // ───────────────────────── internals ─────────────────────────

  private async assertOpen(userId: string, id: string) {
    const s = await this.prisma.reviewSession.findFirst({ where: { id, userId } });
    if (!s) throw sessionNotFound();
    throw new ConflictException({ code: 'SESSION_COMPLETED', message: 'This review session is already complete' });
  }

  /** Joins queue items with the entry content needed to show and reveal a card, preserving order. */
  private async cards(userId: string, items: readonly QueueItem[]) {
    if (items.length === 0) return [];
    const entries = await this.prisma.vocabularyEntry.findMany({
      where: { userId, deletedAt: null, id: { in: items.map((i) => i.entryId) } },
      select: { id: true, term: true, data: true, status: true, category: { select: { slug: true } } },
    });
    const byId = new Map(entries.map((e) => [e.id, e]));
    return items.flatMap((i) => {
      const e = byId.get(i.entryId);
      if (!e) return [];
      return [
        {
          entryId: e.id,
          category: e.category.slug,
          term: e.term,
          status: e.status.toLowerCase(),
          bucket: i.bucket,
          cycleKind: i.cycleKind,
          isRecovery: i.isRecoveryCycle,
          stage: i.pending.stage,
          kind: i.pending.kind,
          dueOn: i.pending.dueOn,
          daysOverdue: i.daysOverdue,
          answer: e.data,
        },
      ];
    });
  }
}

