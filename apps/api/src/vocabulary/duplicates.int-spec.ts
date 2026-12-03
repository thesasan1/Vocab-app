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
});
