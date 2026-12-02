import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { JobsService } from '../jobs/jobs.service';

const TEXT = `Ross: We should put off the party.
Rachel: Someone has to break the ice with the new neighbours.
Joey: Let's just hang out here.`;

async function signUp(app: INestApplication) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .set('X-Client-Type', 'native')
    .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
    .expect(201);
  const token = res.body.accessToken as string;
  return (method: 'get' | 'post' | 'patch', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
}

type Item = { id: string; term: string; confident: boolean; autoApproved: boolean; data: Record<string, unknown>; source: string; status: string; duplicateOf: unknown };

describe('Inbox automation levels, regenerate and Quick Add drafts (D-052)', () => {
  let app: INestApplication;
  let jobs: JobsService;
  beforeAll(async () => {
    ({ app } = await createTestApp());
    jobs = app.get(JobsService);
  });
  afterAll(async () => app.close());

  async function capture(call: Awaited<ReturnType<typeof signUp>>, text = TEXT) {
    const id = (await call('post', '/capture').send({ text }).expect(202)).body.capture.id as string;
    await jobs.drain();
    return (await call('get', `/capture/${id}`).expect(200)).body;
  }

  it('settings default to assisted and validate the threshold', async () => {
    const call = await signUp(app);
    expect((await call('get', '/me/settings').expect(200)).body).toMatchObject({ automationLevel: 'assisted', autoSaveConfidence: 0.9 });
    await call('patch', '/me/settings').send({ autoSaveConfidence: 0.5 }).expect(400);
    await call('patch', '/me/settings').send({ automationLevel: 'everything' }).expect(400);
    expect((await call('patch', '/me/settings').send({ automationLevel: 'smart', autoSaveConfidence: 0.8 }).expect(200)).body).toMatchObject({ automationLevel: 'smart', autoSaveConfidence: 0.8 });
  });

  it('assisted and smart never save on their own; smart marks the confident items', async () => {
    const call = await signUp(app);
    const c = await capture(call);
    expect(c.autoSaved).toBe(0);
    await call('patch', '/me/settings').send({ automationLevel: 'smart', autoSaveConfidence: 0.8 }).expect(200);
    const list = (await call('get', '/inbox').expect(200)).body;
    expect(list.automation).toEqual({ level: 'smart', threshold: 0.8 });
    const conf = Object.fromEntries((list.items as Item[]).map((i) => [i.term, i.confident]));
    expect(conf).toEqual({ 'put off': false, 'break the ice': true, 'hang out': true });
  });

  it('auto saves only confident, new items; uncertain ones and duplicates wait', async () => {
    const call = await signUp(app);
    await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'hang out', data: {} }).expect(201);
    await call('patch', '/me/settings').send({ automationLevel: 'auto', autoSaveConfidence: 0.8 }).expect(200);
    const c = await capture(call);
    expect(c).toMatchObject({ status: 'ready', itemCount: 3, autoSaved: 1 });
    const pending = (await call('get', '/inbox').expect(200)).body.items as Item[];
    expect(pending.map((i) => i.term).sort()).toEqual(['hang out', 'put off']);
    const saved = (await call('get', '/inbox?status=approved').expect(200)).body.items as Item[];
    expect(saved).toEqual([expect.objectContaining({ term: 'break the ice', autoApproved: true })]);
    expect((await call('get', '/vocabulary').expect(200)).body.items).toHaveLength(2);

    // A stricter threshold saves nothing.
    await call('patch', '/me/settings').send({ autoSaveConfidence: 0.95 }).expect(200);
    expect((await capture(call, 'Can we call it a day?')).autoSaved).toBe(0);
  });

  it('regenerate replaces AI values but only fills empty fields the learner edited', async () => {
    const call = await signUp(app);
    await capture(call);
    const items = (await call('get', '/inbox').expect(200)).body.items as Item[];
    const ice = items.find((i) => i.term === 'break the ice')!;
    const fresh = (await call('post', `/inbox/${ice.id}/regenerate`).expect(200)).body as Item;
    expect(fresh.data.meaningEn).toContain('[Mock]');
    expect(fresh.data.meaningFa).toContain('[Mock]');

    const putOff = items.find((i) => i.term === 'put off')!;
    await call('patch', `/inbox/${putOff.id}`).send({ data: { meaningFa: 'عقب انداختن' } }).expect(200);
    const filled = (await call('post', `/inbox/${putOff.id}/regenerate`).expect(200)).body as Item;
    expect(filled.data.meaningFa).toBe('عقب انداختن');
    expect(filled.data.explanationEn).toContain('[Mock]');
  });

  it('Quick Add drafts: kept as typed, enriched in the background above assisted', async () => {
    const call = await signUp(app);
    const plain = (await call('post', '/inbox').send({ term: 'on the fence', category: 'expressions', data: { meaningFa: 'دودل' } }).expect(201)).body as Item;
    expect(plain).toMatchObject({ source: 'quick_add', status: 'pending', data: { meaningFa: 'دودل' } });
    expect(await jobs.drain()).toBe(0);

    await call('patch', '/me/settings').send({ automationLevel: 'smart' }).expect(200);
    const draft = (await call('post', '/inbox').send({ term: 'spill the beans', category: 'expressions', data: { meaningFa: 'لو دادن' } }).expect(201)).body as Item;
    await jobs.drain();
    const after = ((await call('get', '/inbox').expect(200)).body.items as Item[]).find((i) => i.id === draft.id)!;
    expect(after.data.meaningFa).toBe('لو دادن');
    expect(after.data.meaningEn).toContain('[Mock]');

    const bare = (await call('post', '/inbox').send({ term: 'whatever' }).expect(201)).body as Item;
    expect((await call('post', `/inbox/${bare.id}/approve`).send({}).expect(400)).body.error.code).toBe('INBOX_CATEGORY_REQUIRED');
    await call('post', '/inbox').send({ term: 'x', category: 'expressions', data: { bogus: 1 } }).expect(400);
    const ok = (await call('post', `/inbox/${draft.id}/approve`).send({}).expect(200)).body;
    const dup = (await call('post', '/inbox').send({ term: 'Spill the beans', category: 'expressions' }).expect(201)).body as Item;
    expect(dup.duplicateOf).toMatchObject({ id: ok.entryId });
  });
});
