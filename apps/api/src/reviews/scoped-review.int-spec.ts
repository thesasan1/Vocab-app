import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

describe('Scoped review and practice (D-050)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let vocabulary: VocabularyService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    vocabulary = app.get(VocabularyService);
  });
  afterAll(async () => app.close());

  async function setup() {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
      .expect(201);
    const userId = res.body.user.id as string;
    const token = res.body.accessToken as string;
    const call = (method: 'get' | 'post', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
    const friends = (await call('post', '/collections').send({ name: 'Friends' }).expect(201)).body.id as string;
    const s1 = (await call('post', '/collections').send({ name: 'Season 1', parentId: friends }).expect(201)).body.id as string;
    const work = (await call('post', '/collections').send({ name: 'Work' }).expect(201)).body.id as string;
    // All created 3 days ago, so their first review (day 1) is overdue.
    const add = (term: string, category: 'phrasal_verbs' | 'expressions', collectionIds: string[], meaningFa = `معنی ${term}`) =>
      vocabulary.create(userId, { category, term, data: { meaningFa }, collectionIds }, daysAgo(3));
    const a = await add('get along with', 'phrasal_verbs', [s1]);
    const b = await add('hang out', 'phrasal_verbs', [friends]);
    const c = await add('touch base', 'expressions', [work]);
    const d = await add('cut corners', 'expressions', []);
    return { userId, call, friends, s1, work, a, b, c, d };
  }

  it('narrows today’s queue to a collection, nested or not, and to a category', async () => {
    const { call, friends, work, a, b, c } = await setup();
    const all = (await call('get', '/reviews/today').expect(200)).body;
    expect(all.counts.total).toBe(4);

    const nested = (await call('get', `/reviews/today?collectionIds=${friends}`).expect(200)).body;
    expect(nested.items.map((i: { entryId: string }) => i.entryId).sort()).toEqual([a.id, b.id].sort());
    expect(nested.counts).toMatchObject({ total: 2, overdue: 2, active: 2 });
    const direct = (await call('get', `/reviews/today?collectionIds=${friends}&nested=false`).expect(200)).body;
    expect(direct.items.map((i: { entryId: string }) => i.entryId)).toEqual([b.id]);
    const two = (await call('get', `/reviews/today?collectionIds=${friends},${work}&category=expressions`).expect(200)).body;
    expect(two.items.map((i: { entryId: string }) => i.entryId)).toEqual([c.id]);
    await call('get', '/reviews/today?focus=later').expect(400);
  });

  it('a scoped session records the entry’s own review, and the daily queue sees it', async () => {
    const { userId, call, s1, a } = await setup();
    const session = (await call('post', '/reviews/sessions').send({ scope: { collectionIds: [s1] } }).expect(200)).body;
    expect(session.remaining.map((r: { entryId: string }) => r.entryId)).toEqual([a.id]);
    expect(session.scope).toMatchObject({ collectionIds: [s1] });
    // Same scope resumes the same session; the whole queue gets its own.
    expect((await call('post', '/reviews/sessions').send({ scope: { collectionIds: [s1] } }).expect(200)).body.id).toBe(session.id);
    const daily = (await call('post', '/reviews/sessions').send({}).expect(200)).body;
    expect(daily.id).not.toBe(session.id);
    expect(daily.progress.total).toBe(4);

    await call('post', `/reviews/${a.id}/attempt`).set('Idempotency-Key', randomUUID()).send({ outcome: 'remembered', sessionId: session.id }).expect(200);
    expect(await prisma.reviewAttempt.count({ where: { entryId: a.id } })).toBe(1);
    expect(await prisma.reviewSchedule.count({ where: { entryId: a.id } })).toBe(1);
    // The daily session no longer shows it: one schedule, wherever it was reviewed from.
    const after = (await call('post', '/reviews/sessions').send({}).expect(200)).body;
    expect(after.remaining.map((r: { entryId: string }) => r.entryId)).not.toContain(a.id);
    expect((await call('post', '/reviews/sessions').send({ scope: { collectionIds: [s1] } }).expect(200)).body.status).toBe('completed');
    expect(await prisma.reviewSession.count({ where: { userId, scopeKey: '' } })).toBe(1);
  });

  it('refuses another user’s collection', async () => {
    const mine = await setup();
    const other = await setup();
    await other.call('get', `/reviews/today?collectionIds=${mine.friends}`).expect(404);
    await other.call('post', '/reviews/sessions').send({ scope: { collectionIds: [mine.friends] } }).expect(404);
    await other.call('get', `/practice/modes?collectionIds=${mine.friends}`).expect(404);
  });

  it('draws practice questions and distractors only from the scope', async () => {
    const { call, friends, a, b } = await setup();
    const modes = (await call('get', `/practice/modes?collectionIds=${friends}`).expect(200)).body as { mode: string; available: number }[];
    expect(modes.find((m) => m.mode === 'sentence')!.available).toBe(2);
    const quiz = (await call('get', `/practice/quiz?mode=meaning_choice&count=10&collectionIds=${friends}`).expect(200)).body;
    for (const q of quiz.questions as { entryId: string; options: string[] }[]) {
      expect([a.id, b.id]).toContain(q.entryId);
      expect(q.options.every((o) => o === 'معنی get along with' || o === 'معنی hang out')).toBe(true);
    }
  });
});
