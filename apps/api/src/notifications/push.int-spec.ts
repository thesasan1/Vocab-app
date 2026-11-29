import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { NotificationsService } from './notifications.service';
import type { PushPayload, PushSender, PushTarget } from './push';

const DAY = 24 * 60 * 60 * 1000;

class FakeSender implements PushSender {
  readonly enabled = true;
  readonly publicKey = 'BFakePublicKeyForTests';
  sent: { target: PushTarget; payload: PushPayload }[] = [];
  status = new Map<string, number>();
  async send(target: PushTarget, payload: PushPayload) {
    this.sent.push({ target, payload });
    return this.status.get(target.endpoint) ?? 201;
  }
}

describe('Web Push (HTTP, PostgreSQL, fake push service)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let service: NotificationsService;
  let vocabulary: VocabularyService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    service = app.get(NotificationsService);
    vocabulary = app.get(VocabularyService);
  });
  afterAll(async () => app.close());

  async function user(lang = 'en') {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
      .expect(201);
    const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${res.body.accessToken}`);
    await call('patch', '/me/settings').send({ dailyStudyTime: '09:00', interfaceLanguage: lang }).expect(200);
    return { userId: res.body.user.id as string, call };
  }

  const sub = (endpoint = `https://push.example.com/${randomUUID()}`) => ({ endpoint, keys: { p256dh: 'p256dh-key-0123456789abcdef', auth: 'auth-key-0123' }, expirationTime: null });

  async function withSender<T>(s: PushSender, fn: () => PromiseLike<T>): Promise<T> {
    const svc = service as unknown as { push: PushSender };
    const original = svc.push;
    svc.push = s;
    try {
      return await fn();
    } finally {
      svc.push = original;
    }
  }

  it('reports push as disabled without VAPID keys and refuses subscriptions', async () => {
    const { call } = await user();
    expect((await call('get', '/push/config').expect(200)).body).toEqual({ enabled: false, publicKey: null });
    const res = await call('post', '/push/subscriptions').send(sub()).expect(409);
    expect(res.body.error.code).toBe('PUSH_DISABLED');
  });

  it('subscribes, delivers the daily reminder by push, revokes gone endpoints, and unsubscribes', async () => {
    const fake = new FakeSender();
    await withSender(fake, async () => {
      const u = await user('fa');
      expect((await u.call('get', '/push/config').expect(200)).body).toEqual({ enabled: true, publicKey: 'BFakePublicKeyForTests' });
      await u.call('post', '/push/subscriptions').send({ ...sub(), endpoint: 'http://insecure.example.com/x' }).expect(400);
      const phone = sub();
      const laptop = sub();
      await u.call('post', '/push/subscriptions').send(phone).expect(201);
      await u.call('post', '/push/subscriptions').send(phone).expect(201); // idempotent
      await u.call('post', '/push/subscriptions').send(laptop).expect(201);
      expect(await prisma.pushSubscription.count({ where: { userId: u.userId, revokedAt: null } })).toBe(2);

      await vocabulary.create(u.userId, { category: 'expressions', term: `t ${randomUUID()}`, data: {}, tags: [] }, new Date(Date.now() - 3 * DAY));
      fake.status.set(laptop.endpoint, 410); // the laptop's subscription has expired
      const noon = new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00Z');
      await service.runReminders(noon);

      const mine = fake.sent.filter((s) => [phone.endpoint, laptop.endpoint].includes(s.target.endpoint));
      expect(mine).toHaveLength(2);
      expect(mine[0]!.payload).toMatchObject({ title: 'وقت مرور روزانه است', link: '/review', tag: expect.stringMatching(/^DAILY_REVIEW:/) });
      const n = await prisma.notification.findFirstOrThrow({ where: { userId: u.userId } });
      const logs = await prisma.notificationLog.findMany({ where: { notificationId: n.id, channel: 'PUSH' } });
      expect(logs.map((l) => l.status).sort()).toEqual(['FAILED', 'SENT']);
      expect((await prisma.pushSubscription.findUniqueOrThrow({ where: { endpoint: laptop.endpoint } })).revokedAt).not.toBeNull();

      expect((await u.call('post', '/push/test').expect(200)).body).toEqual({ sent: 1 });
      await u.call('delete', '/push/subscriptions').send({ endpoint: phone.endpoint }).expect(204);
      expect((await u.call('post', '/push/test').expect(200)).body).toEqual({ sent: 0 });
    });
  });

  it('moves a device’s subscription to whoever is signed in on it now', async () => {
    const fake = new FakeSender();
    await withSender(fake, async () => {
      const a = await user();
      const b = await user();
      const device = sub();
      await a.call('post', '/push/subscriptions').send(device).expect(201);
      await b.call('post', '/push/subscriptions').send(device).expect(201);
      expect((await prisma.pushSubscription.findUniqueOrThrow({ where: { endpoint: device.endpoint } })).userId).toBe(b.userId);
      expect((await a.call('post', '/push/test').expect(200)).body).toEqual({ sent: 0 });
    });
  });
});
