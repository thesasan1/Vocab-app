import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PLAN_LIMITS, TRIAL_DAYS } from '@vocab/shared';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';

describe('Billing: plans, trial and limits (HTTP, PostgreSQL)', () => {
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

  const endTrial = (userId: string) => prisma.subscription.update({ where: { userId }, data: { trialEndsAt: new Date(Date.now() - 1000) } });

  it('starts every account on a Pro trial', async () => {
    const { call } = await signUp();
    const me = (await call('get', '/billing/me').expect(200)).body;
    expect(me).toMatchObject({ tier: 'pro', inTrial: true, proUntil: null, limits: PLAN_LIMITS.pro, usage: { entries: 0, aiLast24h: 0 } });
    const days = (new Date(me.trialEndsAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(TRIAL_DAYS - 0.01);
    expect(days).toBeLessThanOrEqual(TRIAL_DAYS);
    // Asking again keeps the same trial.
    expect((await call('get', '/billing/me').expect(200)).body.trialEndsAt).toBe(me.trialEndsAt);
  });

  it('falls back to Free after the trial and back to Pro while a paid period runs', async () => {
    const { userId, call } = await signUp();
    await call('get', '/billing/me').expect(200);
    await endTrial(userId);
    expect((await call('get', '/billing/me').expect(200)).body).toMatchObject({ tier: 'free', inTrial: false, limits: PLAN_LIMITS.free });
    await prisma.subscription.update({ where: { userId }, data: { proUntil: new Date(Date.now() + 86_400_000) } });
    expect((await call('get', '/billing/me').expect(200)).body).toMatchObject({ tier: 'pro', inTrial: false });
  });

  it('stops new words at the Free limit with 402 PLAN_LIMIT, keeping existing ones', async () => {
    const { userId, call } = await signUp();
    await call('get', '/billing/me').expect(200);
    await endTrial(userId);
    const category = await prisma.vocabularyCategory.findUniqueOrThrow({ where: { slug: 'expressions' } });
    const max = PLAN_LIMITS.free.maxEntries!;
    await prisma.vocabularyEntry.createMany({
      data: Array.from({ length: max }, (_, i) => ({ userId, categoryId: category.id, term: `term ${i}`, termNormalized: `term ${i}`, data: { meaningFa: 'x' } })),
    });
    const res = await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'Carry out', data: { meaningFa: 'انجام دادن' }, tags: [] }).expect(402);
    expect(res.body.error ?? res.body).toMatchObject({ code: 'PLAN_LIMIT', details: { kind: 'entries', limit: max } });
    expect((await call('get', '/billing/me').expect(200)).body.usage.entries).toBe(max);
    // Deleting one frees a place.
    const one = await prisma.vocabularyEntry.findFirstOrThrow({ where: { userId } });
    await prisma.vocabularyEntry.update({ where: { id: one.id }, data: { deletedAt: new Date() } });
    await call('post', '/vocabulary').send({ category: 'phrasal_verbs', term: 'Carry out', data: { meaningFa: 'انجام دادن' }, tags: [] }).expect(201);
  });

  it('limits AI requests per day on Free', async () => {
    const { userId, call } = await signUp();
    await call('get', '/billing/me').expect(200);
    await endTrial(userId);
    const max = PLAN_LIMITS.free.aiPerDay;
    // Requests older than 24 hours do not count.
    await prisma.aIRequest.createMany({
      data: Array.from({ length: max }, () => ({ userId, provider: 'mock', model: 'mock', purpose: 'entry', input: {}, status: 'SUCCEEDED' as const, createdAt: new Date(Date.now() - 2 * 86_400_000) })),
    });
    const body = { category: 'phrasal_verbs', term: 'put off', mode: 'auto' };
    await call('post', '/ai/suggest-entry').send(body).expect(200);
    await prisma.aIRequest.updateMany({ where: { userId }, data: { createdAt: new Date() } });
    const res = await call('post', '/ai/suggest-entry').send(body).expect(402);
    expect(res.body.error ?? res.body).toMatchObject({ code: 'PLAN_LIMIT', details: { kind: 'ai', limit: max } });
  });

  it('prices plans by country, with a manual override', async () => {
    const plans = (q: string, country?: string) => {
      const r = request(app.getHttpServer()).get(`/api/v1/billing/plans${q}`);
      return (country ? r.set('CF-IPCountry', country) : r).expect(200);
    };
    expect((await plans('', 'IR')).body).toMatchObject({ region: 'ir', detectedRegion: 'ir', trialDays: TRIAL_DAYS, pro: { currency: 'IRT' } });
    expect((await plans('', 'DE')).body).toMatchObject({ region: 'intl', pro: { currency: 'USD' } });
    expect((await plans('?region=intl', 'IR')).body).toMatchObject({ region: 'intl', detectedRegion: 'ir', pro: { currency: 'USD' } });
    expect((await plans('?region=nope')).body.region).toBe('intl');
  });
});
