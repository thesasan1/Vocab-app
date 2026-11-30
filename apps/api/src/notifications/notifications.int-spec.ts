import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { LearningService } from '../learning/learning.service';
import { NotificationsService } from './notifications.service';

const DAY = 24 * 60 * 60 * 1000;

describe('Reminders & in-app notifications (HTTP, PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let vocabulary: VocabularyService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService);
    vocabulary = app.get(VocabularyService);
  });
  afterAll(async () => app.close());

  async function user(settings: Record<string, unknown>, dueItems = 2) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: `${randomUUID()}@example.com`, password: 'correct horse battery', timezone: 'UTC' })
      .expect(201);
    const userId = res.body.user.id as string;
    const call = (method: 'get' | 'post' | 'patch', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${res.body.accessToken}`);
    await call('patch', '/me/settings').send(settings).expect(200);
    for (let i = 0; i < dueItems; i++) await vocabulary.create(userId, { category: 'expressions', term: `term ${i} ${randomUUID()}`, data: {}, tags: [] }, new Date(Date.now() - 3 * DAY));
    return { userId, call };
  }

  const noon = () => new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00Z');
  const mine = (userId: string) => prisma.notification.findMany({ where: { userId } });

  it('creates one daily reminder after the reminder time, with the due count, in the user’s language', async () => {
    const en = await user({ dailyStudyTime: '10:00', notificationsEnabled: true });
    const fa = await user({ dailyStudyTime: '10:00', interfaceLanguage: 'fa' }, 3);
    const late = await user({ dailyStudyTime: '18:00' });
    await notifications.runReminders(noon());
    await notifications.runReminders(new Date(noon().getTime() + 60_000)); // next tick: no duplicate
    const [n] = await mine(en.userId);
    expect(await mine(en.userId)).toHaveLength(1);
    expect(n).toMatchObject({ type: 'DAILY_REVIEW', title: 'Time for your daily review', link: '/review' });
    expect(n!.body).toContain('2 items');
    expect((await mine(fa.userId))[0]!.title).toBe('وقت مرور روزانه است');
    expect(await mine(late.userId)).toHaveLength(0);
    expect(await prisma.notificationLog.count({ where: { notificationId: n!.id, channel: 'IN_APP', status: 'SENT' } })).toBe(1);
  });

  it('skips users who turned reminders off, are in quiet hours, or have nothing due', async () => {
    const off = await user({ dailyStudyTime: '09:00', notificationsEnabled: false });
    const quiet = await user({ dailyStudyTime: '10:31', quietHoursStart: '11:00', quietHoursEnd: '13:00' });
    const empty = await user({ dailyStudyTime: '09:00' }, 0);
    await notifications.runReminders(noon());
    for (const u of [off, quiet, empty]) expect(await mine(u.userId)).toHaveLength(0);
    // After quiet hours end, the held reminder arrives (10:31 reminder, overdue slot not until 13:31)
    await notifications.runReminders(new Date(noon().getTime() + 90 * 60_000));
    expect(await mine(quiet.userId)).toHaveLength(1);
  });

  it('lists, counts, reads and dismisses only the user’s own notifications', async () => {
    const a = await user({ dailyStudyTime: '10:00' });
    const b = await user({ dailyStudyTime: '10:00' });
    await notifications.runReminders(noon());
    const list = (await a.call('get', '/notifications').expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ type: 'daily_review', read: false, link: '/review' });
    expect((await a.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 1 });
    await b.call('post', `/notifications/${list[0].id}/read`).expect(404);
    await a.call('post', `/notifications/${list[0].id}/read`).expect(204);
    expect((await a.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 0 });
    await a.call('post', `/notifications/${list[0].id}/dismiss`).expect(204);
    expect((await a.call('get', '/notifications').expect(200)).body).toEqual([]);
    await b.call('post', '/notifications/read-all').expect(204);
    expect((await b.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 0 });
    await a.call('post', '/notifications/not-a-uuid/read').expect(400);
  });

  it('turns daily reminders on at 20:00 for new accounts', async () => {
    const u = await user({});
    expect((await u.call('get', '/me/settings').expect(200)).body).toMatchObject({ dailyStudyTime: '20:00', notificationsEnabled: true });
  });

  it('marks today’s reminder read once every due review is done', async () => {
    const u = await user({ dailyStudyTime: '00:00' }, 2);
    await notifications.runReminders(new Date());
    expect((await u.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 1 });
    const learning = app.get(LearningService);
    const queue = await learning.dailyQueue(u.userId, new Date());
    await learning.submitReview({ userId: u.userId, entryId: queue.items[0]!.entryId, outcome: 'remembered', idempotencyKey: randomUUID(), now: new Date() });
    expect((await u.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 1 }); // one still due
    await learning.submitReview({ userId: u.userId, entryId: queue.items[1]!.entryId, outcome: 'remembered', idempotencyKey: randomUUID(), now: new Date() });
    expect((await u.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 0 });
    expect((await u.call('get', '/notifications').expect(200)).body[0]).toMatchObject({ type: 'daily_review', read: true });
  });
});
