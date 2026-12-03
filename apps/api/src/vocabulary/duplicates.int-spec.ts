import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { DuplicatesService } from './duplicates.service';

async function signUp(app: INestApplication) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .set('X-Client-Type', 'native')
    .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
    .expect(201);
  const token = res.body.accessToken as string;
  return (method: 'get' | 'post', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
}

describe('Layered duplicate detection (D-054)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp());
  });
  afterAll(async () => app.close());

  it('finds exact, variant and similar entries, and asks the AI only when told to', async () => {
    const call = await signUp(app);
    const add = async (category: string, term: string) => (await call('post', '/vocabulary').send({ category, term, data: {} }).expect(201)).body.id as string;
    const ice = await add('expressions', 'break the ice');
    const putOff = await add('phrasal_verbs', 'put sth off');
    const leg = await add('expressions', 'break a leg');

    const check = async (body: object) => (await call('post', '/vocabulary/duplicates').send(body).expect(200)).body.candidates as { id: string; layer: string; aiSame?: boolean }[];

    expect(await check({ category: 'expressions', term: 'Break the ice' })).toEqual([expect.objectContaining({ id: ice, layer: 'exact', score: 1 })]);
    const broke = await check({ category: 'expressions', term: 'broke the ice!' });
    expect(broke[0]).toEqual(expect.objectContaining({ id: ice, layer: 'variant' }));
    expect((await check({ category: 'phrasal_verbs', term: 'to put something off' }))[0]).toEqual(expect.objectContaining({ id: putOff, layer: 'variant' }));

    const similar = await check({ category: 'expressions', term: 'break a leg tonight' });
    expect(similar.find((c) => c.id === leg)?.layer).toBe('similar');
    expect(similar.every((c) => c.aiSame === undefined)).toBe(true);

    const judged = await check({ category: 'expressions', term: 'break a leg tonight', ai: true });
    expect(judged.find((c) => c.id === leg)?.aiSame).toBe(true); // mock: same first word

    // Excluding the entry being edited, and nothing for an unrelated term
    expect(await check({ term: 'break the ice', excludeId: ice })).not.toContainEqual(expect.objectContaining({ id: ice }));
    expect(await check({ term: 'on the same page' })).toEqual([]);
  });

  it('flags inbox items that are variants of saved entries, and backfills old keys', async () => {
    const call = await signUp(app);
    const ice = (await call('post', '/vocabulary').send({ category: 'expressions', term: 'breaking the ice', data: {} }).expect(201)).body.id as string;
    const prisma = app.get(PrismaService);
    await prisma.vocabularyEntry.update({ where: { id: ice }, data: { matchKey: null } });
    expect(await app.get(DuplicatesService).backfill()).toBeGreaterThanOrEqual(1);
    expect((await prisma.vocabularyEntry.findUniqueOrThrow({ where: { id: ice } })).matchKey).toBe('break the ice');

    const id = (await call('post', '/capture').send({ text: 'She broke the ice with a joke.' }).expect(202)).body.capture.id as string;
    await app.get(JobsService).drain();
    const items = (await call('get', `/inbox?captureId=${id}`).expect(200)).body.items as { term: string; duplicateOf: { id: string } | null }[];
    expect(items.find((i) => i.term === 'break the ice')?.duplicateOf?.id).toBe(ice);
  });

  it('merges one entry into another without losing anything (D-055)', async () => {
    const call = await signUp(app);
    const target = (await call('post', '/vocabulary').send({ category: 'expressions', term: 'break the ice', data: { meaningFa: 'یخ را شکستن' }, tags: ['social'] }).expect(201)).body;
    const source = (
      await call('post', '/vocabulary')
        .send({ category: 'expressions', term: 'broke the ice', data: { meaningFa: 'نباید جایگزین شود', example: 'She broke the ice with a joke.' }, tags: ['b1'] })
        .expect(201)
    ).body;
    const col = (await call('post', '/collections').send({ name: 'Friends' }).expect(201)).body;
    await call('post', `/collections/${col.id}/entries`).send({ entryIds: [source.id] }).expect(200);
    await call('post', `/vocabulary/${source.id}/occurrences`).send({ sentence: 'He broke the ice at dinner.', locator: {} }).expect(201);

    expect((await call('post', `/vocabulary/${target.id}/merge`).send({ sourceId: target.id }).expect(400)).body.error.code).toBe('MERGE_SAME_ENTRY');
    const merged = (await call('post', `/vocabulary/${target.id}/merge`).send({ sourceId: source.id }).expect(200)).body;
    expect(merged.term).toBe('break the ice');
    expect(merged.data.meaningFa).toBe('یخ را شکستن'); // never overwritten
    expect(merged.data.example).toBe('She broke the ice with a joke.'); // filled
    expect([...merged.tags].sort()).toEqual(['b1', 'social']);
    expect(merged.collections.map((c: { id: string }) => c.id)).toEqual([col.id]);

    const occ = (await call('get', `/vocabulary/${target.id}/occurrences`).expect(200)).body as { sentence: string }[];
    expect(occ.map((o) => o.sentence)).toContain('He broke the ice at dinner.');
    await call('get', `/vocabulary/${source.id}`).expect(404);
    expect((await call('get', '/vocabulary').expect(200)).body.items).toHaveLength(1);

    const events = (await call('get', `/vocabulary/${target.id}/history`).expect(200)).body.events as { type: string; data: { mergedFrom?: { term: string }; filled?: string[] } }[];
    const ev = events.find((e) => e.type === 'entry_merged')!;
    expect(ev.data.mergedFrom?.term).toBe('broke the ice');
    expect(ev.data.filled).toEqual(['example']);
    // Merging again (the source is gone) is refused
    await call('post', `/vocabulary/${target.id}/merge`).send({ sourceId: source.id }).expect(404);
  });

  it('adds an inbox item to an entry that is another form of it (D-055)', async () => {
    const call = await signUp(app);
    const ice = (await call('post', '/vocabulary').send({ category: 'expressions', term: 'breaking the ice', data: {} }).expect(201)).body.id as string;
    const id = (await call('post', '/capture').send({ text: 'She broke the ice with a joke.' }).expect(202)).body.capture.id as string;
    await app.get(JobsService).drain();
    const item = ((await call('get', `/inbox?captureId=${id}`).expect(200)).body.items as { id: string; term: string }[]).find((i) => i.term === 'break the ice')!;
    const r = (await call('post', `/inbox/${item.id}/approve`).send({ addToExisting: true }).expect(200)).body;
    expect(r.entryId).toBe(ice);
    expect((await call('get', '/vocabulary').expect(200)).body.items).toHaveLength(1);
    expect((await call('get', `/vocabulary/${ice}/occurrences`).expect(200)).body[0].sentence).toBe('She broke the ice with a joke.');
  });
});
