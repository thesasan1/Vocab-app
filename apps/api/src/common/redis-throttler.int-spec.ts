import type { INestApplication } from '@nestjs/common';
import Redis from 'ioredis';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { RedisThrottlerStorage } from './redis-throttler.storage';

const REDIS = process.env.REDIS_TEST_URL;
const login = (app: INestApplication) =>
  request(app.getHttpServer()).post('/api/v1/auth/login').set('x-forwarded-for', '203.0.113.7').send({ email: 'nobody@example.com', password: 'wrong-password-1' });

describe('Rate limiting when Redis is down', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp({ REDIS_URL: 'redis://127.0.0.1:1', AUTH_RATE_LIMIT_PER_MINUTE: '3' }));
  });
  afterAll(async () => app.close());

  it('keeps serving and still limits, in memory', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await login(app)).status);
    expect(codes.slice(0, 3).every((c) => c === 401)).toBe(true);
    expect(codes.slice(3)).toEqual([429, 429]);
  });
});

(REDIS ? describe : describe.skip)('Rate limiting shared through Redis', () => {
  let a: INestApplication;
  let b: INestApplication;
  let redis: Redis;
  beforeAll(async () => {
    redis = new Redis(REDIS!);
    await redis.flushdb();
    ({ app: a } = await createTestApp({ REDIS_URL: REDIS!, AUTH_RATE_LIMIT_PER_MINUTE: '3' }));
    ({ app: b } = await createTestApp({ REDIS_URL: REDIS!, AUTH_RATE_LIMIT_PER_MINUTE: '3' }));
  });
  afterAll(async () => {
    await a.close();
    await b.close();
    await redis.quit();
  });

  it('counts one client across two API instances', async () => {
    const codes = [(await login(a)).status, (await login(b)).status, (await login(a)).status, (await login(b)).status];
    expect(codes).toEqual([401, 401, 401, 429]);
    const res = await login(a);
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after-auth'] ?? res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('stores counters with expiry under the vocab:rl prefix', async () => {
    const keys = await redis.keys('vocab:rl:auth:*');
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(await redis.pttl(k)).toBeGreaterThan(0);
  });

  it('the storage reports window and block times in seconds', async () => {
    const s = new RedisThrottlerStorage(redis, undefined, 'vocab:rltest:');
    const r1 = await s.increment('k', 60_000, 1, 30_000, 't');
    expect(r1).toMatchObject({ totalHits: 1, isBlocked: false, timeToBlockExpire: 0 });
    expect(r1.timeToExpire).toBeGreaterThan(55);
    const r2 = await s.increment('k', 60_000, 1, 30_000, 't');
    expect(r2).toMatchObject({ totalHits: 2, isBlocked: true });
    expect(r2.timeToBlockExpire).toBe(30);
  });
});
