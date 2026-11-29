import { ConflictException, NotFoundException } from '@nestjs/common';
import { LearningEngineError } from '@vocab/learning-engine';
import { PrismaService } from '../prisma/prisma.service';
import { LearningService } from './learning.service';
import { at, createEntry, createUser, key } from '../../test/factories';

const EVIDENCE = {
  meaningRecalled: true,
  structureUnderstood: true,
  exampleSentence: 'The team carried out a careful survey.',
  usageDemonstrated: true,
};

describe('LearningService (PostgreSQL)', () => {
  const prisma = new PrismaService();
  const learning = new LearningService(prisma);

  beforeAll(async () => prisma.$connect());
  afterAll(async () => prisma.$disconnect());

  async function pending(entryId: string) {
    return prisma.reviewSchedule.findUniqueOrThrow({ where: { entryId } });
  }
  const dueOn = async (entryId: string) => (await pending(entryId)).dueOn.toISOString().slice(0, 10);

  async function reviewUntilArchiveOrMastered(userId: string, entryId: string) {
    for (;;) {
      const s = await prisma.reviewSchedule.findUnique({ where: { entryId }, include: { cycle: true } });
      if (!s || s.cycle.kind !== 'ACTIVE') return;
      await learning.submitReview({ userId, entryId, outcome: 'remembered', idempotencyKey: key(), now: at(s.dueOn.toISOString().slice(0, 10)) });
    }
  }

  it('creates the initial cycle, schedule and creation events with the entry', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    expect(await dueOn(entry.id)).toBe('2026-01-11');
    const h = await learning.history(user.id, entry.id);
    expect(h.cycles).toEqual([expect.objectContaining({ kind: 'active', sequence: 1, status: 'in_progress', startedOn: '2026-01-10' })]);
    expect(h.events.map((e) => e.type)).toEqual(['entry_created', 'cycle_started']);
  });

  it('uses the user timezone for calendar dates', async () => {
    const user = await createUser(prisma, 'Asia/Tehran');
    const entry = await createEntry(prisma, learning, user.id, new Date('2026-01-10T21:00:00Z')); // 00:30 Jan 11 in Tehran
    expect(await dueOn(entry.id)).toBe('2026-01-12');
  });

  it('runs a full active cycle, mastery confirmation and archive retention (Journeys B + C)', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    await reviewUntilArchiveOrMastered(user.id, entry.id);

    let e = await prisma.vocabularyEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(e.status).toBe('MASTERED');
    expect(e.masteryEligibleAt).not.toBeNull();
    expect(await prisma.reviewSchedule.findUnique({ where: { entryId: entry.id } })).toBeNull();

    const r = await learning.confirmMastery({ userId: user.id, entryId: entry.id, evidence: EVIDENCE, now: at('2026-02-10') });
    expect(r).toMatchObject({ entryStatus: 'archived', archiveCycle: 1, firstReviewOn: '2026-02-17' });

    await learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: key(), now: at('2026-02-17') });
    expect(await dueOn(entry.id)).toBe('2026-03-10');

    e = await prisma.vocabularyEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(e.status).toBe('ARCHIVED');
    const archive = await prisma.learningCycle.findFirstOrThrow({ where: { entryId: entry.id, kind: 'ARCHIVE' } });
    expect(archive.masteryEvidence).toMatchObject({ exampleSentence: EVIDENCE.exampleSentence });
    const h = await learning.history(user.id, entry.id);
    expect(h.attempts).toHaveLength(6);
    expect(h.events.map((x) => x.type)).toEqual(expect.arrayContaining(['mastery_eligible', 'mastery_confirmed', 'archived']));
  });

  it('reactivates a forgotten archive item and preserves the old cycle (Journey D)', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    await reviewUntilArchiveOrMastered(user.id, entry.id);
    await learning.confirmMastery({ userId: user.id, entryId: entry.id, evidence: EVIDENCE, now: at('2026-02-10') });
    const res = await learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'forgotten', idempotencyKey: key(), now: at('2026-02-20') });
    expect(res).toMatchObject({ entryStatus: 'reactivated', recoveryStarted: true, nextReview: { stage: 1, dueOn: '2026-02-21', cycleKind: 'active' } });

    const cycles = await prisma.learningCycle.findMany({ where: { entryId: entry.id }, orderBy: { createdAt: 'asc' } });
    expect(cycles.map((c) => [c.kind, c.sequence, c.status, c.reason])).toEqual([
      ['ACTIVE', 1, 'COMPLETED', 'INITIAL'],
      ['ARCHIVE', 1, 'CLOSED_FORGOTTEN', 'MASTERY_CONFIRMED'],
      ['ACTIVE', 2, 'IN_PROGRESS', 'FORGOTTEN_ARCHIVE'],
    ]);

    // Can be mastered and archived again, creating a second archive cycle.
    await reviewUntilArchiveOrMastered(user.id, entry.id);
    const again = await learning.confirmMastery({ userId: user.id, entryId: entry.id, evidence: EVIDENCE, now: at('2026-03-30') });
    expect(again.archiveCycle).toBe(2);
    const types = (await learning.history(user.id, entry.id)).events.map((x) => x.type);
    expect(types.filter((t) => t === 'archived')).toHaveLength(2);
    expect(types).toContain('archive_reactivated');
  });

  it('records difficult reinforcement without advancing', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    const r = await learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'difficult', idempotencyKey: key(), now: at('2026-01-11') });
    expect(r).toMatchObject({ entryStatus: 'difficult', nextReview: { stage: 1, kind: 'reinforcement', dueOn: '2026-01-12' } });
    const s = await pending(entry.id);
    expect(s.targetOn.toISOString().slice(0, 10)).toBe('2026-01-11');
  });

  it('is idempotent: the same key returns the same result and records one attempt', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    const k = key();
    const a = await learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: k, now: at('2026-01-11') });
    const b = await learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: k, now: at('2026-01-11') });
    expect(b).toEqual(a);
    expect(await prisma.reviewAttempt.count({ where: { entryId: entry.id } })).toBe(1);
    await expect(
      learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'forgotten', idempotencyKey: k, now: at('2026-01-11') }),
    ).rejects.toThrow(ConflictException);
  });

  it('handles concurrent duplicate submissions safely', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    const k = key();
    const results = await Promise.allSettled(
      [1, 2, 3].map(() => learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: k, now: at('2026-01-11') })),
    );
    const ok = results.filter((r) => r.status === 'fulfilled');
    expect(ok.length).toBeGreaterThanOrEqual(1);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(ConflictException);
    expect(await prisma.reviewAttempt.count({ where: { entryId: entry.id } })).toBe(1);
  });

  it('rejects a second review of the same due item with a different key', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    await learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: key(), now: at('2026-01-11') });
    await expect(
      learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: key(), now: at('2026-01-11') }),
    ).rejects.toThrow(LearningEngineError); // next stage is not due yet
  });

  it('rolls back everything when a transition fails part-way', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    await expect(
      learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: key(), sessionId: '00000000-0000-0000-0000-000000000000', now: at('2026-01-11') }),
    ).rejects.toThrow(NotFoundException);
    expect(await prisma.reviewAttempt.count({ where: { entryId: entry.id } })).toBe(0);
    expect((await prisma.vocabularyEntry.findUniqueOrThrow({ where: { id: entry.id } })).version).toBe(0);
  });

  it('enforces ownership', async () => {
    const owner = await createUser(prisma);
    const other = await createUser(prisma);
    const entry = await createEntry(prisma, learning, owner.id, at('2026-01-10'));
    await expect(
      learning.submitReview({ userId: other.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: key(), now: at('2026-01-11') }),
    ).rejects.toThrow(NotFoundException);
    await expect(learning.history(other.id, entry.id)).rejects.toThrow(NotFoundException);
    expect((await learning.dailyQueue(other.id, at('2026-01-11'))).items).toHaveLength(0);
  });

  it('builds the daily queue with spec priorities', async () => {
    const user = await createUser(prisma);
    const late = await createEntry(prisma, learning, user.id, at('2026-01-01'), 'late');
    const today = await createEntry(prisma, learning, user.id, at('2026-01-09'), 'today');
    const recovery = await createEntry(prisma, learning, user.id, at('2026-01-05'), 'recovery');
    await createEntry(prisma, learning, user.id, at('2026-01-10'), 'future');
    await learning.submitReview({ userId: user.id, entryId: recovery.id, outcome: 'forgotten', idempotencyKey: key(), now: at('2026-01-09') });
    const q = await learning.dailyQueue(user.id, at('2026-01-10'));
    expect(q.items.map((i) => i.entryId)).toEqual([recovery.id, late.id, today.id]);
    expect(q.counts).toMatchObject({ total: 3, recovery: 1, active_overdue: 1, active_today: 1, overdue: 1 });
  });

  it('keeps history append-only at the database level', async () => {
    const user = await createUser(prisma);
    const entry = await createEntry(prisma, learning, user.id, at('2026-01-10'));
    const r = await learning.submitReview({ userId: user.id, entryId: entry.id, outcome: 'remembered', idempotencyKey: key(), now: at('2026-01-11') });
    await expect(prisma.reviewAttempt.update({ where: { id: r.attemptId }, data: { outcome: 'FORGOTTEN' } })).rejects.toThrow(/append-only/);
  });
});
