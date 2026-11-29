import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from './ai.service';
import { DisabledAiProvider } from './mock.provider';
import { AiPermanentError, AiTransientError, type AiProvider } from './provider';

describe('AI suggestions (HTTP, PostgreSQL, mock provider)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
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
    return { userId: res.body.user.id as string, call };
  }

  /** Swap the provider for one test (the service holds it privately). */
  async function withProvider<T>(p: AiProvider, fn: () => PromiseLike<T>): Promise<T> {
    const svc = app.get(AiService) as unknown as { provider: AiProvider };
    const original = svc.provider;
    svc.provider = p;
    try {
      return await fn();
    } finally {
      svc.provider = original;
    }
  }

  it('reports the active provider and requires auth', async () => {
    const { call } = await signUp();
    expect((await call('get', '/ai/status').expect(200)).body).toEqual({ provider: 'mock', mock: true, enabled: true });
    await request(app.getHttpServer()).post('/api/v1/ai/suggest-entry').send({}).expect(401);
  });

  it('fills every generatable field in auto mode and logs the request with its prompt version', async () => {
    const { call, userId } = await signUp();
    const res = await call('post', '/ai/suggest-entry').send({ category: 'phrasal_verbs', term: 'put off', mode: 'auto' }).expect(200);
    expect(res.body.provider).toEqual({ name: 'mock', mock: true });
    expect(res.body.fields).not.toContain('pronunciation');
    expect(res.body.fields).not.toContain('notes');
    expect(res.body.suggestions).toMatchObject({ meaningFa: expect.stringContaining('[Mock]'), transitivity: 'transitive', synonyms: expect.any(Array) });
    expect(res.body.suggestions.pronunciation).toBeUndefined();
    const row = await prisma.aIRequest.findUniqueOrThrow({ where: { id: res.body.requestId }, include: { promptVersion: true } });
    expect(row).toMatchObject({ userId, status: 'SUCCEEDED', provider: 'mock', purpose: 'vocabulary.suggest' });
    expect(row.promptVersion).toMatchObject({ key: 'vocabulary.generate.phrasal_verbs', version: 1 });
    // Nothing was saved to the notebook
    expect(await prisma.vocabularyEntry.count({ where: { userId } })).toBe(0);
  });

  it('hybrid mode never regenerates what the learner wrote; selected fields can be regenerated', async () => {
    const { call } = await signUp();
    const hybrid = await call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'a piece of cake', mode: 'hybrid', existing: { meaningFa: 'خیلی آسان', example: 'It was easy.' } }).expect(200);
    expect(hybrid.body.fields).not.toEqual(expect.arrayContaining(['meaningFa', 'example']));
    expect(hybrid.body.suggestions.meaningFa).toBeUndefined();
    expect(hybrid.body.suggestions.meaningEn).toBeTruthy();

    const selected = await call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'a piece of cake', mode: 'hybrid', existing: { meaningFa: 'خیلی آسان' }, fields: ['example', 'context'] }).expect(200);
    expect(Object.keys(selected.body.suggestions).sort()).toEqual(['context', 'example']);

    const ambiguous = await call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'ambiguous thing', mode: 'auto' }).expect(200);
    expect(ambiguous.body.ambiguity).toContain('more than one');
  });

  it('validates input', async () => {
    const { call } = await signUp();
    await call('post', '/ai/suggest-entry').send({ category: 'idioms', term: 'x', mode: 'auto' }).expect(400);
    await call('post', '/ai/suggest-entry').send({ category: 'expressions', term: '', mode: 'auto' }).expect(400);
  });

  it('drops invalid fields, keeps valid ones, and records a partial result', async () => {
    const { call } = await signUp();
    const res = await withProvider(
      { name: 'test', isMock: true, complete: async () => ({ text: JSON.stringify({ meaningEn: 'very easy', register: 'slangy', madeUp: 'x', pronunciation: '/ˈfeɪk/' }), model: 't' }) },
      () => call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'a piece of cake', mode: 'auto' }).expect(200),
    );
    expect(res.body.suggestions).toEqual({ meaningEn: 'very easy' });
    expect(res.body.rejected.map((r: { field: string }) => r.field).sort()).toEqual(['madeUp', 'register']);
    expect((await prisma.aIRequest.findUniqueOrThrow({ where: { id: res.body.requestId } })).status).toBe('PARTIAL');
  });

  it('retries a transient failure once, then reports the assistant unavailable without losing anything', async () => {
    const { call, userId } = await signUp();
    let calls = 0;
    const flaky: AiProvider = { name: 'test', isMock: true, complete: async () => (++calls === 1 ? Promise.reject(new AiTransientError('timeout')) : { text: '{"meaningEn":"ok"}', model: 't' }) };
    const ok = await withProvider(flaky, () => call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'x y', mode: 'auto' }).expect(200));
    expect(ok.body.suggestions).toEqual({ meaningEn: 'ok' });
    expect(calls).toBe(2);

    calls = 0;
    const down: AiProvider = { name: 'test', isMock: true, complete: async () => (++calls, Promise.reject(new AiPermanentError('401'))) };
    const res = await withProvider(down, () => call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'x y', mode: 'auto' }).expect(503));
    expect(res.body.error.code).toBe('AI_UNAVAILABLE');
    expect(calls).toBe(1); // permanent errors are not retried

    const junk: AiProvider = { name: 'test', isMock: true, complete: async () => ({ text: 'not json', model: 't' }) };
    const bad = await withProvider(junk, () => call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'x y', mode: 'auto' }).expect(502));
    expect(bad.body.error.code).toBe('AI_INVALID_RESPONSE');
    expect(await prisma.aIRequest.count({ where: { userId, status: 'FAILED' } })).toBe(2);
  });

  it('limits generations per user per hour across instances (counted in the database)', async () => {
    const { call, userId } = await signUp();
    await prisma.aIRequest.createMany({ data: Array.from({ length: 60 }, () => ({ userId, provider: 'mock', model: 'mock-1', purpose: 'vocabulary.suggest', input: {}, status: 'SUCCEEDED' as const })) });
    const res = await call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'x y', mode: 'auto' }).expect(429);
    expect(res.body.error.code).toBe('AI_RATE_LIMITED');
    const other = await signUp();
    await other.call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'x y', mode: 'auto' }).expect(200);
  });

  it('can be turned off (AI_PROVIDER=none): status says so and calls answer unavailable', async () => {
    const { call } = await signUp();
    await withProvider(new DisabledAiProvider(), async () => {
      expect((await call('get', '/ai/status').expect(200)).body).toEqual({ provider: 'none', mock: false, enabled: false });
      const res = await call('post', '/ai/suggest-entry').send({ category: 'expressions', term: 'x y', mode: 'auto' }).expect(503);
      expect(res.body.error.code).toBe('AI_UNAVAILABLE');
    });
  });
});
