import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { AiService } from '../ai/ai.service';
import { AiTransientError } from '../ai/provider';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';

const TEXT = `Ross: We should put off the party.
Rachel: Fine. Someone has to break the ice with the new neighbours.
Joey: Let's just hang out here.`;

async function signUp(app: INestApplication) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .set('X-Client-Type', 'native')
    .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
    .expect(201);
  const token = res.body.accessToken as string;
  const call = (method: 'get' | 'post' | 'patch' | 'put', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
  return { userId: res.body.user.id as string, call };
}

type Item = { id: string; term: string; category: string | null; lowConfidence: boolean; duplicateOf: { id: string } | null; sentence: string | null; status: string; entryId: string | null };

describe('Smart Capture and Learning Inbox (D-051)', () => {
  let app: INestApplication;
  let jobs: JobsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    jobs = app.get(JobsService);
    prisma = app.get(PrismaService);
  });
  afterAll(async () => app.close());
  afterEach(() => jest.restoreAllMocks());

  async function capture(call: Awaited<ReturnType<typeof signUp>>['call'], body: object) {
    const res = await call('post', '/capture').send(body).expect(202);
    expect(res.body.capture.status).toBe('processing');
    await jobs.drain();
    const done = (await call('get', `/capture/${res.body.capture.id}`).expect(200)).body;
    const items = (await call('get', `/inbox?captureId=${res.body.capture.id}`).expect(200)).body.items as Item[];
    return { capture: done, items };
  }

  it('extracts items into the inbox, marks duplicates and low confidence, and ignores a repeat paste', async () => {
    const { call } = await signUp(app);
    await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'hang out', data: {} }).expect(201);
    const { capture: c, items } = await capture(call, { text: TEXT, sourceTitle: 'Friends S01E01' });
    expect(c).toMatchObject({ status: 'ready', itemCount: 3, manual: false });
    expect(items.map((i) => i.term).sort()).toEqual(['break the ice', 'hang out', 'put off']);
    const byTerm = Object.fromEntries(items.map((i) => [i.term, i]));
    expect(byTerm['put off']!.lowConfidence).toBe(true);
    expect(byTerm['break the ice']!.lowConfidence).toBe(false);
    expect(byTerm['hang out']!.duplicateOf).not.toBeNull();
    expect(byTerm['put off']!.sentence).toBe('Ross: We should put off the party.');

    const again = await call('post', '/capture').send({ text: `  ${TEXT.replace(/\n/g, '\n\n')} ` }).expect(200);
    expect(again.body).toMatchObject({ reused: true, capture: { id: c.id } });
    expect((await call('get', '/inbox').expect(200)).body.counts.pending).toBe(3);
    // The pasted text is never logged with the AI request.
    const log = await prisma.aIRequest.findFirst({ where: { purpose: 'capture.extract' }, orderBy: { createdAt: 'desc' } });
    expect(JSON.stringify(log!.input)).not.toContain('party');
  });

  it('edits, approves into the notebook with context and collection, and refuses a second approval', async () => {
    const { call } = await signUp(app);
    const col = (await call('post', '/collections').send({ name: 'Friends' }).expect(201)).body.id as string;
    const { items } = await capture(call, { text: TEXT, sourceTitle: 'Friends S01E01', collectionId: col });
    const putOff = items.find((i) => i.term === 'put off')!;
    const edited = (await call('patch', `/inbox/${putOff.id}`).send({ data: { meaningFa: 'عقب انداختن', example: 'Don’t put it off.' } }).expect(200)).body;
    expect(edited).toMatchObject({ userEdited: true, data: { meaningFa: 'عقب انداختن' } });
    await call('patch', `/inbox/${putOff.id}`).send({ data: { bogus: 1 } }).expect(400);

    const approved = (await call('post', `/inbox/${putOff.id}/approve`).send({}).expect(200)).body;
    expect(approved.status).toBe('approved');
    const entry = (await call('get', `/vocabulary/${approved.entryId}`).expect(200)).body;
    expect(entry).toMatchObject({ term: 'put off', category: 'phrasal_verbs', data: { meaningFa: 'عقب انداختن' } });
    expect(entry.collections.map((x: { id: string }) => x.id)).toEqual([col]);
    const occ = (await call('get', `/vocabulary/${approved.entryId}/occurrences`).expect(200)).body;
    expect(occ[0]).toMatchObject({ sentence: 'Ross: We should put off the party.', source: { title: 'Friends S01E01' } });
    expect((await call('post', `/inbox/${putOff.id}/approve`).send({}).expect(409)).body.error.code).toBe('INBOX_ALREADY_DECIDED');

    const ice = items.find((i) => i.term === 'break the ice')!;
    expect((await call('post', `/inbox/${ice.id}/reject`).expect(200)).body.status).toBe('rejected');
    expect((await call('get', '/inbox?status=rejected').expect(200)).body.items).toHaveLength(1);
  });

  it('a duplicate is refused unless added to the existing entry as a context', async () => {
    const { call } = await signUp(app);
    const existing = (await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'hang out', data: {} }).expect(201)).body;
    const { items } = await capture(call, { text: TEXT });
    const dup = items.find((i) => i.term === 'hang out')!;
    expect((await call('post', `/inbox/${dup.id}/approve`).send({}).expect(409)).body.error.code).toBe('DUPLICATE_ENTRY');
    const r = (await call('post', `/inbox/${dup.id}/approve`).send({ addToExisting: true }).expect(200)).body;
    expect(r.entryId).toBe(existing.id);
    expect((await call('get', '/vocabulary').expect(200)).body.items).toHaveLength(1);
    expect((await call('get', `/vocabulary/${existing.id}/occurrences`).expect(200)).body[0].sentence).toBe("Joey: Let's just hang out here.");
  });

  it('batch-approves, each item on its own', async () => {
    const { call } = await signUp(app);
    await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'hang out', data: {} }).expect(201);
    const { items } = await capture(call, { text: TEXT });
    const r = (await call('post', '/inbox/approve').send({ ids: items.map((i) => i.id) }).expect(200)).body;
    expect(r.approved).toBe(2);
    expect(r.results.find((x: { ok: boolean }) => !x.ok).code).toBe('DUPLICATE_ENTRY');
    expect((await call('get', '/inbox').expect(200)).body.counts.pending).toBe(1);
  });

  it('retries a failing extraction with backoff, marks it failed, and can be retried by the learner', async () => {
    const { call } = await signUp(app);
    const ai = app.get(AiService);
    const spy = jest.spyOn(ai, 'extractItems').mockRejectedValue(new AiTransientError('timeout'));
    const res = await call('post', '/capture').send({ text: 'We should call it a day.' }).expect(202);
    let t = Date.now();
    for (let i = 0; i < 3; i++) {
      await jobs.runOnce(new Date(t));
      t += 10 * 60_000;
    }
    expect(spy).toHaveBeenCalledTimes(3);
    expect((await call('get', `/capture/${res.body.capture.id}`).expect(200)).body).toMatchObject({ status: 'failed', error: 'AI_FAILED' });
    spy.mockRestore();
    expect((await call('post', `/capture/${res.body.capture.id}/retry`).expect(202)).body.status).toBe('processing');
    await jobs.drain();
    expect((await call('get', `/capture/${res.body.capture.id}`).expect(200)).body).toMatchObject({ status: 'ready', itemCount: 1 });
    await call('post', `/capture/${res.body.capture.id}/retry`).expect(409);
  });

  it('keeps every user’s captures and inbox private', async () => {
    const a = await signUp(app);
    const b = await signUp(app);
    const col = (await a.call('post', '/collections').send({ name: 'Mine' }).expect(201)).body.id as string;
    const { capture: c, items } = await capture(a.call, { text: TEXT });
    await b.call('get', `/capture/${c.id}`).expect(404);
    await b.call('post', `/inbox/${items[0]!.id}/approve`).send({}).expect(404);
    await b.call('patch', `/inbox/${items[0]!.id}`).send({ term: 'x' }).expect(404);
    await b.call('post', '/capture').send({ text: 'anything', collectionId: col }).expect(404);
    expect((await b.call('post', '/inbox/reject').send({ ids: items.map((i) => i.id) }).expect(200)).body.rejected).toBe(0);
    expect((await b.call('get', '/inbox').expect(200)).body.items).toHaveLength(0);
  });
});

describe('Capture with AI turned off', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp({ AI_PROVIDER: 'none' }));
  });
  afterAll(async () => app.close());

  it('splits by line for manual completion; a category is required before approval', async () => {
    const { call } = await signUp(app);
    const res = await call('post', '/capture').send({ text: '- break the ice\n- call it a day' }).expect(201);
    expect(res.body.capture).toMatchObject({ status: 'ready', manual: true, itemCount: 2 });
    const items = (await call('get', '/inbox').expect(200)).body.items as Item[];
    expect(items.every((i) => i.category === null)).toBe(true);
    const first = items.find((i) => i.term === 'break the ice')!;
    expect((await call('post', `/inbox/${first.id}/approve`).send({}).expect(400)).body.error.code).toBe('INBOX_CATEGORY_REQUIRED');
    await call('patch', `/inbox/${first.id}`).send({ category: 'expressions', data: { meaningFa: 'یخ را شکستن' } }).expect(200);
    const ok = (await call('post', `/inbox/${first.id}/approve`).send({}).expect(200)).body;
    expect(ok.entryId).toBeTruthy();
  });
});
