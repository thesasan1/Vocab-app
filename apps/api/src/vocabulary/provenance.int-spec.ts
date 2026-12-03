import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { JobsService } from '../jobs/jobs.service';

async function signUp(app: INestApplication) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .set('X-Client-Type', 'native')
    .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
    .expect(201);
  const token = res.body.accessToken as string;
  return (method: 'get' | 'post' | 'patch', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
}

describe('Field provenance and edit history (D-053)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp());
  });
  afterAll(async () => app.close());

  it('records ai, ai_edited and user fields on save and keeps the edit history', async () => {
    const call = await signUp(app);
    const created = (
      await call('post', '/vocabulary')
        .send({
          category: 'expressions',
          term: 'a piece of cake',
          data: { meaningEn: 'very easy', meaningFa: 'خیلی آسان', register: 'informal' },
          aiValues: { meaningEn: '[Mock] easy', register: 'informal', usage: 'unused' },
        })
        .expect(201)
    ).body;
    expect(created.fieldSources).toEqual({ meaningEn: 'ai_edited', meaningFa: 'user', register: 'ai' });

    const edited = (await call('patch', `/vocabulary/${created.id}`).send({ term: 'piece of cake', data: { meaningEn: 'very easy', meaningFa: 'آسان', register: 'neutral' } }).expect(200)).body;
    expect(edited.fieldSources).toEqual({ meaningEn: 'ai_edited', meaningFa: 'user', register: 'ai_edited' });

    // Same data again records nothing new.
    await call('patch', `/vocabulary/${created.id}`).send({ data: { meaningEn: 'very easy', meaningFa: 'آسان', register: 'neutral' } }).expect(200);

    const history = (await call('get', `/vocabulary/${created.id}/history`).expect(200)).body;
    const edits = history.events.filter((e: { type: string }) => e.type === 'entry_edited');
    expect(edits).toHaveLength(1);
    expect(edits[0].data.changes).toHaveLength(3);
    expect(edits[0].data.changes).toEqual(
      expect.arrayContaining([
        { field: 'term', from: 'a piece of cake', to: 'piece of cake' },
        { field: 'meaningFa', from: 'خیلی آسان', to: 'آسان' },
        { field: 'register', from: 'informal', to: 'neutral' },
      ]),
    );

    // AI filling an empty field during an edit is recorded as AI.
    const filled = (await call('patch', `/vocabulary/${created.id}`).send({ data: { meaningEn: 'very easy', meaningFa: 'آسان', register: 'neutral', context: 'casual' }, aiValues: { context: 'casual' } }).expect(200)).body;
    expect(filled.fieldSources.context).toBe('ai');
    await call('patch', `/vocabulary/${created.id}`).send({ aiValues: {} }).expect(400);
  });

  it('carries inbox provenance into the notebook', async () => {
    const call = await signUp(app);
    const id = (await call('post', '/capture').send({ text: 'Someone has to break the ice. Let us hang out.' }).expect(202)).body.capture.id as string;
    await app.get(JobsService).drain();
    const items = (await call('get', `/inbox?captureId=${id}`).expect(200)).body.items as { id: string; term: string; data: Record<string, unknown>; fieldSources: Record<string, string> }[];
    const ice = items.find((i) => i.term === 'break the ice')!;
    const keys = Object.keys(ice.data);
    expect(keys.length).toBeGreaterThan(0);
    expect(Object.values(ice.fieldSources).every((s) => s === 'ai')).toBe(true);

    const edited = (await call('patch', `/inbox/${ice.id}`).send({ data: { ...ice.data, meaningFa: 'یخ را شکستن' } }).expect(200)).body;
    expect(edited.fieldSources.meaningFa).toBe(keys.includes('meaningFa') ? 'ai_edited' : 'user');

    const { entryId } = (await call('post', `/inbox/${ice.id}/approve`).send({}).expect(200)).body;
    const entry = (await call('get', `/vocabulary/${entryId}`).expect(200)).body;
    expect(entry.fieldSources).toEqual(edited.fieldSources);
  });
});
