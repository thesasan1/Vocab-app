import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';

const DAY = 24 * 60 * 60 * 1000;

describe('Analytics (HTTP, PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let vocabulary: VocabularyService;
  let learning: LearningService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    vocabulary = app.get(VocabularyService);
    learning = app.get(LearningService);
  });
  afterAll(async () => app.close());

  async function signUp() {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
      .expect(201);
    const userId = res.body.user.id as string;
    const call = (path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set('Authorization', `Bearer ${res.body.accessToken}`);
    return { userId, call };
  }

  /** Answers an entry's pending review on its due date (or `at`). */
  async function answer(userId: string, entryId: string, outcome: 'remembered' | 'difficult' | 'forgotten', at?: Date) {
    const s = await prisma.reviewSchedule.findUniqueOrThrow({ where: { entryId } });
    return learning.submitReview({ userId, entryId, outcome, idempotencyKey: randomUUID(), now: at ?? new Date(s.dueOn.getTime() + 10 * 60 * 60 * 1000) });
  }

  it('starts empty', async () => {
    const { call } = await signUp();
    const s = (await call('/analytics/summary').expect(200)).body;
    expect(s).toMatchObject({ streak: { current: 0, longest: 0 }, entries: { total: 0 }, last30: { reviews: 0, retention: null }, hardest: [], dueToday: 0 });
    expect(s.retentionByCategory).toHaveLength(3);
    const a = (await call('/analytics/activity').expect(200)).body;
    expect(a.days).toHaveLength(30);
    expect(a.days.every((d: { remembered: number }) => d.remembered === 0)).toBe(true);
  });

  it('reports streaks, outcomes, retention by category and the hardest items, scoped to the user', async () => {
    const { userId, call } = await signUp();
    const now = Date.now();
    const easy = await vocabulary.create(userId, { category: 'phrasal_verbs', term: 'pick up', data: {}, tags: [] }, new Date(now - 4 * DAY));
    const hard = await vocabulary.create(userId, { category: 'expressions', term: 'by and large', data: {}, tags: [] }, new Date(now - 4 * DAY));
    // Three consecutive days of reviews ending today: day -3, -2 (difficult reinforcement), -1? use explicit times
    await answer(userId, easy.id, 'remembered', new Date(now - 3 * DAY)); // stage 1 due day -3
    await answer(userId, hard.id, 'forgotten', new Date(now - 3 * DAY));
    await answer(userId, hard.id, 'difficult', new Date(now - 2 * DAY));
    await answer(userId, hard.id, 'forgotten', new Date(now - 1 * DAY));
    await answer(userId, hard.id, 'remembered', new Date(now));

    const s = (await call('/analytics/summary').expect(200)).body;
    expect(s.streak).toEqual({ current: 4, longest: 4 });
    expect(s.entries.total).toBe(2);
    expect(s.entries.byCategory).toEqual({ phrasal_verbs: 1, expressions: 1 });
    expect(s.last30).toMatchObject({ reviews: 5, remembered: 2, difficult: 1, forgotten: 2, retention: 50 });
    const pv = s.retentionByCategory.find((c: { category: string }) => c.category === 'phrasal_verbs');
    expect(pv).toEqual({ category: 'phrasal_verbs', attempts: 1, retention: 100 });
    expect(s.hardest[0]).toMatchObject({ entryId: hard.id, term: 'by and large', forgotten: 2, difficult: 1 });

    const a = (await call('/analytics/activity?days=7').expect(200)).body.days;
    expect(a).toHaveLength(7);
    expect(a.reduce((n: number, d: { forgotten: number }) => n + d.forgotten, 0)).toBe(2);
    expect(a.at(-1)).toMatchObject({ remembered: 1 });

    // Deleted entries drop out; other users see nothing of this
    await vocabulary.remove(userId, hard.id);
    const after = (await call('/analytics/summary').expect(200)).body;
    expect(after.hardest).toEqual([]);
    expect(after.entries.total).toBe(1);
    const other = await signUp();
    expect((await other.call('/analytics/summary').expect(200)).body.last30.reviews).toBe(0);
  });

  it('validates the range', async () => {
    const { call } = await signUp();
    await call('/analytics/activity?days=3').expect(400);
    await call('/analytics/activity?days=500').expect(400);
  });
});
