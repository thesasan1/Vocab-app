import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

describe('Reviews & archive (HTTP, PostgreSQL)', () => {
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
    const token = res.body.accessToken as string;
    const call = (method: 'get' | 'post', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
    const add = (term: string, createdAt: Date) =>
      vocabulary.create(res.body.user.id, { category: 'phrasal_verbs', term, data: { meaningFa: `معنی ${term}` }, tags: [] }, createdAt);
    return { userId: res.body.user.id as string, call, add };
  }

  const answer = (call: Awaited<ReturnType<typeof signUp>>['call'], entryId: string, outcome: string, key: string = randomUUID(), sessionId?: string) =>
    call('post', `/reviews/${entryId}/attempt`).set('Idempotency-Key', key).send({ outcome, ...(sessionId ? { sessionId } : {}) });

  it('builds today’s queue with cards in priority order', async () => {
    const { call, add } = await signUp();
    const dueToday = await add('carry out', daysAgo(1));
    const overdue = await add('put off', daysAgo(4));
    await add('look up', new Date());
    const res = await call('get', '/reviews/today').expect(200);
    expect(res.body.counts).toMatchObject({ total: 2, overdue: 1, active_overdue: 1, active_today: 1 });
    expect(res.body.items.map((i: { entryId: string }) => i.entryId)).toEqual([overdue.id, dueToday.id]);
    expect(res.body.items[0]).toMatchObject({ term: 'put off', bucket: 'active_overdue', stage: 1, cycleKind: 'active', answer: { meaningFa: 'معنی put off' } });
    expect(res.body.items[0].daysOverdue).toBeGreaterThan(0);
    const od = await call('get', '/reviews/overdue').expect(200);
    expect(od.body.items.map((i: { entryId: string }) => i.entryId)).toEqual([overdue.id]);
  });

  it('records attempts idempotently and validates input', async () => {
    const { call, add, userId } = await signUp();
    const e = await add('give up', daysAgo(1));
    await call('post', `/reviews/${e.id}/attempt`).send({ outcome: 'remembered' }).expect(400);
    await answer(call, e.id, 'maybe').expect(400);
    await answer(call, e.id, 'remembered', 'bad key with spaces').expect(400);

    const key = randomUUID();
    const first = await answer(call, e.id, 'remembered', key).expect(200);
    expect(first.body).toMatchObject({ entryId: e.id, outcome: 'remembered', entryStatus: 'learning', nextReview: { stage: 2 } });
    const retry = await answer(call, e.id, 'remembered', key).expect(200);
    expect(retry.body).toEqual(first.body);
    const reused = await answer(call, e.id, 'forgotten', key).expect(409);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await prisma.reviewAttempt.count({ where: { userId } })).toBe(1);

    // Not due again yet.
    const early = await answer(call, e.id, 'remembered').expect(422);
    expect(early.body.error.code).toBe('REVIEW_NOT_DUE');

    const other = await signUp();
    const nf = await answer(other.call, e.id, 'remembered').expect(404);
    expect(nf.body.error.code).toBe('ENTRY_NOT_FOUND');
  });

  it('runs a resumable session: snapshot, progress, pause, resume, completion summary', async () => {
    const { call, add } = await signUp();
    const a = await add('bring up', daysAgo(5));
    const b = await add('turn down', daysAgo(1));

    const starts = await Promise.all([1, 2, 3].map(() => call('post', '/reviews/sessions').expect(200)));
    const id = starts[0]!.body.id;
    expect(new Set(starts.map((s) => s.body.id))).toEqual(new Set([id]));
    expect(starts[0]!.body).toMatchObject({ status: 'in_progress', progress: { total: 2, answered: 0, remaining: 2 } });
    expect(starts[0]!.body.remaining.map((c: { entryId: string }) => c.entryId)).toEqual([a.id, b.id]);

    await answer(call, a.id, 'forgotten', randomUUID(), id).expect(200);
    const mid = await call('get', `/reviews/sessions/${id}`).expect(200);
    expect(mid.body).toMatchObject({ progress: { answered: 1, remaining: 1 }, summary: { attempts: 1, forgotten: 1 } });
    expect(mid.body.remaining.map((c: { entryId: string }) => c.entryId)).toEqual([b.id]);

    const paused = await call('post', `/reviews/sessions/${id}/pause`).expect(200);
    expect(paused.body.status).toBe('paused');
    const resumed = await call('post', '/reviews/sessions').expect(200);
    expect(resumed.body).toMatchObject({ id, status: 'in_progress', progress: { answered: 1, remaining: 1 } });

    await answer(call, b.id, 'difficult', randomUUID(), id).expect(200);
    const done = await call('get', `/reviews/sessions/${id}`).expect(200);
    expect(done.body).toMatchObject({ status: 'completed', progress: { total: 2, answered: 2, remaining: 0 }, summary: { attempts: 2, forgotten: 1, difficult: 1, remembered: 0 } });
    expect(done.body.completedAt).toBeTruthy();

    // A forgotten item restarted as a recovery cycle must not reappear in this session.
    expect(done.body.remaining).toEqual([]);
    const late = await answer(call, a.id, 'remembered', randomUUID(), id);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('SESSION_COMPLETED');
    await call('post', `/reviews/sessions/${id}/pause`).expect(409);

    const next = await call('post', '/reviews/sessions').expect(200);
    expect(next.body.id).not.toBe(id);
  });

  it('keeps sessions private', async () => {
    const a = await signUp();
    const b = await signUp();
    const e = await b.add('set up', daysAgo(1));
    const s = await a.call('post', '/reviews/sessions').expect(200);
    await b.call('get', `/reviews/sessions/${s.body.id}`).expect(404);
    await b.call('post', `/reviews/sessions/${s.body.id}/pause`).expect(404);
    const r = await answer(b.call, e.id, 'remembered', randomUUID(), s.body.id).expect(404);
    expect(r.body.error.code).toBe('SESSION_NOT_FOUND');
  });

  it('lists review history newest first with filters and a cursor', async () => {
    const { call, add } = await signUp();
    const x = await add('pick up', daysAgo(1));
    const y = await add('drop off', daysAgo(1));
    const z = await add('hang out', daysAgo(1));
    await answer(call, x.id, 'remembered').expect(200);
    await answer(call, y.id, 'difficult').expect(200);
    await answer(call, z.id, 'forgotten').expect(200);
    const all = await call('get', '/reviews/history').expect(200);
    expect(all.body.items.map((i: { term: string }) => i.term)).toEqual(['hang out', 'drop off', 'pick up']);
    expect((await call('get', '/reviews/history?outcome=difficult').expect(200)).body.items.map((i: { term: string }) => i.term)).toEqual(['drop off']);
    expect((await call('get', `/reviews/history?entryId=${x.id}`).expect(200)).body.items).toHaveLength(1);
    const p1 = await call('get', '/reviews/history?limit=2').expect(200);
    const p2 = await call('get', `/reviews/history?limit=2&cursor=${p1.body.nextCursor}`).expect(200);
    expect([...p1.body.items, ...p2.body.items].map((i: { term: string }) => i.term)).toEqual(['hang out', 'drop off', 'pick up']);
    expect(p2.body.nextCursor).toBeNull();
    const other = await signUp();
    expect((await other.call('get', '/reviews/history').expect(200)).body.items).toEqual([]);
    await other.call('get', `/reviews/history?cursor=${p1.body.nextCursor}`).expect(400);
  });

  it('confirms mastery into the Archive only with complete evidence', async () => {
    const { call, add, userId } = await signUp();
    const e = await add('figure out', daysAgo(60));
    // Answer every stage of the active cycle on its due date.
    for (let i = 0; i < 10; i++) {
      const s = await prisma.reviewSchedule.findUnique({ where: { entryId: e.id }, include: { cycle: true } });
      if (!s || s.cycle.kind !== 'ACTIVE') break;
      await learning.submitReview({ userId, entryId: e.id, outcome: 'remembered', idempotencyKey: randomUUID(), now: new Date(s.dueOn.getTime() + 10 * 60 * 60 * 1000) });
    }
    expect((await call('get', `/vocabulary/${e.id}`).expect(200)).body).toMatchObject({ status: 'mastered', masteryEligible: true });

    const evidence = { meaningRecalled: true, structureUnderstood: true, exampleSentence: 'We need to figure out a plan.', usageDemonstrated: true };
    await call('post', `/archive/${e.id}/confirm-mastery`).send({ ...evidence, exampleSentence: '' }).expect(400);
    const notMet = await call('post', `/archive/${e.id}/confirm-mastery`).send({ ...evidence, usageDemonstrated: false }).expect(409);
    expect(notMet.body.error.code).toBe('MASTERY_CRITERIA_NOT_MET');

    const ok = await call('post', `/archive/${e.id}/confirm-mastery`).send(evidence).expect(200);
    expect(ok.body).toMatchObject({ status: 'archived', collection: 'archive', masteryEligible: false, nextReview: { cycleKind: 'archive', stage: 1, isDue: false } });
    await call('post', `/archive/${e.id}/confirm-mastery`).send(evidence).expect(409);

    const archive = await call('get', '/archive').expect(200);
    expect(archive.body.items.map((i: { id: string }) => i.id)).toEqual([e.id]);
    expect((await call('get', '/vocabulary?collection=active').expect(200)).body.items).toEqual([]);
    await call('get', '/archive?collection=all').expect(400);
    expect((await call('get', '/archive/due').expect(200)).body.count).toBe(0);
    const h = await call('get', `/archive/${e.id}/history`).expect(200);
    expect(h.body.events.map((x: { type: string }) => x.type)).toContain('mastery_confirmed');

    const other = await signUp();
    await other.call('post', `/archive/${e.id}/confirm-mastery`).send(evidence).expect(404);
  });
});
