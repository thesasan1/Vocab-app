import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';

const PASSWORD = 'correct horse battery';

describe('Vocabulary notebook (HTTP, PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
  });
  afterAll(async () => app.close());

  async function signUp(timezone = 'Asia/Tehran') {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: `${randomUUID()}@example.com`, password: PASSWORD, timezone })
      .expect(201);
    const token = res.body.accessToken as string;
    const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
      request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
    return { userId: res.body.user.id as string, call };
  }

  type Caller = Awaited<ReturnType<typeof signUp>>['call'];
  const pv = (call: Caller, term: string, extra: Record<string, unknown> = {}) =>
    call('post', '/vocabulary').send({ category: 'phrasal_verbs', term, data: { meaningFa: 'انجام دادن', ...extra }, tags: [] });

  it('lists categories with their fields', async () => {
    const { call } = await signUp();
    const res = await call('get', '/categories').expect(200);
    expect(res.body.map((c: { slug: string }) => c.slug)).toEqual(['expressions', 'phrasal_verbs', 'common_mistakes']);
    expect(res.body[1].fields).toContain('separability');
  });

  it('creates an entry and its first learning cycle atomically', async () => {
    const { call, userId } = await signUp('Asia/Tehran');
    const res = await call('post', '/vocabulary')
      .send({ category: 'phrasal_verbs', term: 'Carry out', data: { meaningFa: 'انجام دادن', separability: 'separable', synonyms: ['perform'] }, tags: ['Work', 'work', 'b1'] })
      .expect(201);
    expect(res.body).toMatchObject({
      category: 'phrasal_verbs',
      term: 'Carry out',
      status: 'new',
      collection: 'active',
      tags: ['b1', 'work'],
      nextReview: { stage: 1, kind: 'stage', cycleKind: 'active', isDue: false },
    });
    const cycles = await prisma.learningCycle.findMany({ where: { entryId: res.body.id } });
    expect(cycles).toHaveLength(1);
    expect(cycles[0]!.timezone).toBe('Asia/Tehran');
    const history = await call('get', `/vocabulary/${res.body.id}/history`).expect(200);
    expect(history.body.events.map((e: { type: string }) => e.type).slice(0, 2)).toEqual(['entry_created', 'cycle_started']);
    expect(await prisma.vocabularyEntry.count({ where: { userId } })).toBe(1);
  });

  it('validates category data and rejects unknown fields', async () => {
    const { call } = await signUp();
    await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'give up', data: { separability: 'sometimes' } }).expect(400);
    await call('post', '/vocabulary').send({ category: 'expressions', term: 'by and large', data: { separability: 'separable' } }).expect(400);
    await call('post', '/vocabulary').send({ category: 'nouns', term: 'dog', data: {} }).expect(400);
    await call('post', '/vocabulary').send({ category: 'expressions', term: '   ', data: {} }).expect(400);
  });

  it('prevents duplicates per category (case/space-insensitive), including concurrent creates', async () => {
    const { call, userId } = await signUp();
    const first = await pv(call, 'look up').expect(201);
    const dup = await pv(call, '  Look   UP ').expect(409);
    expect(dup.body.error).toMatchObject({ code: 'DUPLICATE_ENTRY', details: { existingId: first.body.id } });
    // Same term in another category is fine.
    await call('post', '/vocabulary').send({ category: 'expressions', term: 'look up', data: {} }).expect(201);

    const results = await Promise.all([1, 2, 3, 4].map(() => pv(call, 'set off')));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await prisma.vocabularyEntry.count({ where: { userId, termNormalized: 'set off' } })).toBe(1);
    expect(await prisma.learningCycle.count({ where: { userId, entry: { termNormalized: 'set off' } } })).toBe(1);
  });

  it('updates term, data and tags, records an edit event and keeps duplicate protection', async () => {
    const { call } = await signUp();
    const a = await pv(call, 'bring up').expect(201);
    await pv(call, 'bring about').expect(201);
    await call('patch', `/vocabulary/${a.body.id}`).send({ term: 'Bring About' }).expect(409);
    await call('patch', `/vocabulary/${a.body.id}`).send({ data: { transitivity: 'maybe' } }).expect(400);
    await call('patch', `/vocabulary/${a.body.id}`).send({ category: 'expressions' }).expect(400);
    const u = await call('patch', `/vocabulary/${a.body.id}`)
      .send({ term: 'bring up', data: { explanationEn: 'to raise a topic', transitivity: 'transitive' }, tags: ['conversation'] })
      .expect(200);
    expect(u.body).toMatchObject({ term: 'bring up', data: { explanationEn: 'to raise a topic', transitivity: 'transitive' }, tags: ['conversation'] });
    expect(u.body.data.meaningFa).toBeUndefined(); // data is replaced, not merged
    const h = await call('get', `/vocabulary/${a.body.id}/history`).expect(200);
    const edit = h.body.events.find((e: { type: string }) => e.type === 'entry_edited');
    expect(edit.data.fields.sort()).toEqual(['data', 'tags']);
  });

  it('searches term, data and tags; filters; sorts; and paginates with a cursor', async () => {
    const { call } = await signUp();
    await pv(call, 'carry out', { synonyms: ['perform'] }).expect(201);
    await pv(call, 'put off', { explanationEn: 'postpone' }).expect(201);
    await call('post', '/vocabulary').send({ category: 'expressions', term: 'a piece of cake', data: { meaningEn: 'very easy' }, tags: ['idiom'] }).expect(201);
    await call('post', '/vocabulary').send({ category: 'common_mistakes', term: 'He go to school', data: { correctSentence: 'He goes to school' } }).expect(201);

    const terms = async (qs: string) => (await call('get', `/vocabulary?${qs}`).expect(200)).body.items.map((e: { term: string }) => e.term);
    expect(await terms('q=PERFORM')).toEqual(['carry out']);
    expect(await terms('q=postpone')).toEqual(['put off']);
    expect(await terms('q=idiom')).toEqual(['a piece of cake']);
    expect(await terms('q=انجام')).toEqual(['put off', 'carry out']);
    expect(await terms('q=100%25')).toEqual([]);
    expect(await terms('category=phrasal_verbs&sort=term_asc')).toEqual(['carry out', 'put off']);
    expect(await terms('category=expressions,common_mistakes&sort=term_desc')).toEqual(['He go to school', 'a piece of cake']);
    expect(await terms('tag=idiom')).toEqual(['a piece of cake']);
    expect(await terms('status=new&collection=active&sort=created_asc')).toHaveLength(4);
    expect(await terms('collection=archive')).toEqual([]);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: request.Response = await call('get', `/vocabulary?sort=term_asc&limit=3${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
      seen.push(...res.body.items.map((e: { term: string }) => e.term));
      cursor = res.body.nextCursor;
    } while (cursor);
    expect(seen).toEqual(['a piece of cake', 'carry out', 'He go to school', 'put off']);

    await call('get', '/vocabulary?cursor=bogus').expect(400);
    await call('get', '/vocabulary?limit=1000').expect(400);
    await call('get', '/vocabulary?userId=someone').expect(400);
  });

  it('enforces ownership on every operation', async () => {
    const a = await signUp();
    const b = await signUp();
    const entry = await pv(a.call, 'turn down').expect(201);
    await b.call('get', `/vocabulary/${entry.body.id}`).expect(404);
    await b.call('get', `/vocabulary/${entry.body.id}/history`).expect(404);
    await b.call('patch', `/vocabulary/${entry.body.id}`).send({ term: 'mine now' }).expect(404);
    await b.call('delete', `/vocabulary/${entry.body.id}`).expect(404);
    expect((await b.call('get', '/vocabulary').expect(200)).body.items).toEqual([]);
    const cursor = Buffer.from(entry.body.id).toString('base64url');
    await b.call('get', `/vocabulary?cursor=${cursor}`).expect(400);
    await pv(b.call, 'turn down').expect(201); // duplicates are per user
    await a.call('get', `/vocabulary/${entry.body.id}`).expect(200);
  });

  it('soft-deletes: entry leaves the notebook and queue but history is kept', async () => {
    const { call, userId } = await signUp();
    const e = await pv(call, 'give in', {}).expect(201);
    await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'give out', data: {}, tags: ['tmp'] }).expect(201);
    await call('delete', `/vocabulary/${e.body.id}`).expect(204);
    await call('get', `/vocabulary/${e.body.id}`).expect(404);
    await call('delete', `/vocabulary/${e.body.id}`).expect(404);
    expect((await call('get', '/vocabulary').expect(200)).body.items.map((x: { term: string }) => x.term)).toEqual(['give out']);
    expect(await prisma.entryEvent.count({ where: { entryId: e.body.id } })).toBeGreaterThan(0);
    expect(await prisma.learningCycle.count({ where: { entryId: e.body.id } })).toBe(1);
    // The term can be added again after deletion.
    await pv(call, 'give in').expect(201);
    expect(await prisma.vocabularyEntry.count({ where: { userId, termNormalized: 'give in' } })).toBe(2);
  });

  it('lists tags with counts of live entries', async () => {
    const { call } = await signUp();
    const x = await call('post', '/vocabulary').send({ category: 'expressions', term: 'on the fence', data: {}, tags: ['idiom', 'opinion'] }).expect(201);
    await call('post', '/vocabulary').send({ category: 'expressions', term: 'over the moon', data: {}, tags: ['idiom'] }).expect(201);
    expect((await call('get', '/tags').expect(200)).body).toEqual([{ name: 'idiom', count: 2 }, { name: 'opinion', count: 1 }]);
    await call('delete', `/vocabulary/${x.body.id}`).expect(204);
    expect((await call('get', '/tags').expect(200)).body).toEqual([{ name: 'idiom', count: 1 }]);
  });

  it('requires authentication', async () => {
    await request(app.getHttpServer()).get('/api/v1/vocabulary').expect(401);
    await request(app.getHttpServer()).post('/api/v1/vocabulary').send({}).expect(401);
  });
});
