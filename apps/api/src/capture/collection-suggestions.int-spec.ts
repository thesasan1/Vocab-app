import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { JobsService } from '../jobs/jobs.service';

const TEXT = `Ross: We should put off the party.
Rachel: Fine. Someone has to break the ice with the new neighbours.`;

async function signUp(app: INestApplication) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .set('X-Client-Type', 'native')
    .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
    .expect(201);
  const token = res.body.accessToken as string;
  return (method: 'get' | 'post' | 'patch', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
}

type Suggestion = { existing: { id: string; trail: string[]; confidence: number }[]; create: { parentId: string | null; parentTrail: string[]; names: string[] } | null; preselected: string[]; applied: boolean } | null;

describe('Collection suggestions for captures (D-056)', () => {
  let app: INestApplication;
  let jobs: JobsService;
  beforeAll(async () => {
    ({ app } = await createTestApp());
    jobs = app.get(JobsService);
  });
  afterAll(async () => app.close());

  async function capture(call: Awaited<ReturnType<typeof signUp>>, body: object) {
    const id = (await call('post', '/capture').send(body).expect(202)).body.capture.id as string;
    await jobs.drain();
    const c = (await call('get', `/capture/${id}`).expect(200)).body as { id: string; collectionSuggestion: Suggestion };
    const items = (await call('get', `/inbox?captureId=${id}`).expect(200)).body.items as { id: string; collectionIds: string[] }[];
    return { c, items };
  }
  const col = async (call: Awaited<ReturnType<typeof signUp>>, name: string, parentId?: string) => (await call('post', '/collections').send({ name, parentId }).expect(201)).body.id as string;

  it('suggests the matching episode and the missing part of a series, and creates it only when asked', async () => {
    const call = await signUp(app);
    const friends = await col(call, 'Friends');
    const s1 = await col(call, 'Season 1', friends);

    const { c, items } = await capture(call, { text: TEXT, sourceTitle: 'Friends S01E03' });
    expect(c.collectionSuggestion!.existing[0]).toMatchObject({ id: s1, trail: ['Friends', 'Season 1'] });
    expect(c.collectionSuggestion!.create).toEqual({ parentId: s1, parentTrail: ['Friends', 'Season 1'], names: ['Episode 3'] });
    expect(c.collectionSuggestion!.applied).toBe(false);
    // Assisted (default): nothing is filed or created on its own
    expect(items.every((i) => i.collectionIds.length === 0)).toBe(true);
    expect((await call('get', '/collections').expect(200)).body).toHaveLength(2);

    await call('post', `/capture/${c.id}/collections`).send({ collectionIds: [randomUUID()] }).expect(404);
    const r = (await call('post', `/capture/${c.id}/collections`).send({ collectionIds: [s1], create: true }).expect(200)).body;
    const all = (await call('get', '/collections').expect(200)).body as { id: string; name: string; parentId: string | null }[];
    const ep3 = all.find((x) => x.name === 'Episode 3')!;
    expect(ep3.parentId).toBe(s1);
    expect(r.collectionIds).toEqual([s1, ep3.id]);
    expect(r.capture.collectionSuggestion.applied).toBe(true);
    const after = (await call('get', `/inbox?captureId=${c.id}`).expect(200)).body.items as { collectionIds: string[] }[];
    expect(after.every((i) => [s1, ep3.id].every((x) => i.collectionIds.includes(x)))).toBe(true);

    // Approving files the entry in both
    const first = (await call('get', `/inbox?captureId=${c.id}`).expect(200)).body.items.find((i: { category: string | null }) => i.category) as { id: string };
    const approved = (await call('post', `/inbox/${first.id}/approve`).send({}).expect(200)).body;
    const entry = (await call('get', `/vocabulary/${approved.entryId}`).expect(200)).body;
    expect(entry.collections.map((x: { id: string }) => x.id).sort()).toEqual([s1, ep3.id].sort());

    // A second paste from the same episode now points straight at it, with nothing to create
    const again = await capture(call, { text: 'Joey: Let us just hang out here.', sourceTitle: 'Friends 1x03' });
    expect(again.c.collectionSuggestion!.existing[0]!.id).toBe(ep3.id);
    expect(again.c.collectionSuggestion!.create).toBeNull();
  });

  it('proposes a new series at the top level, and stays quiet for plain notes', async () => {
    const call = await signUp(app);
    const { c } = await capture(call, { text: TEXT, sourceTitle: 'Breaking Bad S02E01' });
    expect(c.collectionSuggestion!.existing).toEqual([]);
    expect(c.collectionSuggestion!.create).toEqual({ parentId: null, parentTrail: [], names: ['Breaking Bad', 'Season 2', 'Episode 1'] });
    const plain = await capture(call, { text: 'We should put off the meeting.' });
    expect(plain.c.collectionSuggestion).toBeNull();
    await call('post', `/capture/${plain.c.id}/collections`).send({ create: true }).expect(409);
  });

  it('pre-selects confident existing collections at the smart level, but never creates any', async () => {
    const call = await signUp(app);
    const friends = await col(call, 'Friends');
    await call('patch', '/me/settings').send({ automationLevel: 'smart', autoSaveConfidence: 0.8 }).expect(200);
    const { c, items } = await capture(call, { text: TEXT, sourceTitle: 'Friends S01E01' });
    expect(c.collectionSuggestion!.preselected).toEqual([friends]);
    expect(items.every((i) => i.collectionIds.includes(friends))).toBe(true);
    expect((await call('get', '/collections').expect(200)).body).toHaveLength(1);
  });

  it('skips suggestions when a collection was chosen for the capture', async () => {
    const call = await signUp(app);
    const notes = await col(call, 'Friends');
    const { c, items } = await capture(call, { text: TEXT, sourceTitle: 'Friends S01E01', collectionId: notes });
    expect(c.collectionSuggestion).toBeNull();
    expect(items.every((i) => i.collectionIds.length === 1)).toBe(true);
  });
});
