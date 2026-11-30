import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from '../../test/app';
import { EmailService } from '../email/email.service';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { NotificationsService } from './notifications.service';

const DAY = 24 * 60 * 60 * 1000;
const MIN = 60_000;

describe('Notification types, preferences and channels (D-043, PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let vocabulary: VocabularyService;
  let learning: LearningService;
  let email: EmailService;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService);
    vocabulary = app.get(VocabularyService);
    learning = app.get(LearningService);
    email = app.get(EmailService);
  });
  afterAll(async () => app.close());

  async function user(settings: Record<string, unknown>, dueItems = 2) {
    const address = `${randomUUID()}@example.com`;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'native')
      .send({ email: address, password: 'correct horse battery', timezone: 'UTC' })
      .expect(201);
    const userId = res.body.user.id as string;
    const call = (method: 'get' | 'post' | 'patch', path: string) => request(app.getHttpServer())[method](`/api/v1${path}`).set('Authorization', `Bearer ${res.body.accessToken}`);
    await call('patch', '/me/settings').send(settings).expect(200);
    for (let i = 0; i < dueItems; i++) await vocabulary.create(userId, { category: 'expressions', term: `term ${i} ${randomUUID()}`, data: {}, tags: [] }, new Date(Date.now() - 3 * DAY));
    return { userId, call, address };
  }

  const today = () => new Date().toISOString().slice(0, 10);
  const at = (hhmm: string, dayOffset = 0) => new Date(new Date(`${today()}T${hhmm}:00Z`).getTime() + dayOffset * DAY);
  const mine = (userId: string, type?: string) => prisma.notification.findMany({ where: { userId, ...(type ? { type: type as never } : {}) }, orderBy: { createdAt: 'asc' } });
  const tick = async (now: Date) => {
    await notifications.runReminders(now);
  };

  it('sends a "still overdue" reminder three hours after the daily one, at most every other day, and not after a review', async () => {
    const u = await user({ dailyStudyTime: '06:00' });
    const quiet = await user({ dailyStudyTime: '06:00' });
    await tick(at('12:00')); // daily reminder now; overdue slot is due too but waits three hours after it
    expect((await mine(u.userId)).map((n) => n.type)).toEqual(['DAILY_REVIEW']);
    await tick(at('14:59'));
    expect(await mine(u.userId, 'OVERDUE_REVIEW')).toHaveLength(0);
    // The other user reviews one item before the overdue slot: no overdue reminder for them
    const q = await learning.dailyQueue(quiet.userId, at('15:00'));
    await learning.submitReview({ userId: quiet.userId, entryId: q.items[0]!.entryId, outcome: 'remembered', idempotencyKey: randomUUID(), now: at('14:00') });
    await tick(at('15:00'));
    const [overdue] = await mine(u.userId, 'OVERDUE_REVIEW');
    expect(overdue).toMatchObject({ title: 'Some reviews are overdue', link: '/review' });
    expect(overdue!.body).toContain('2 items are past due');
    expect(await mine(quiet.userId, 'OVERDUE_REVIEW')).toHaveLength(0);
    // Tomorrow: a new daily reminder, but no second overdue one in a row
    await tick(at('12:00', 1));
    await tick(at('16:00', 1));
    expect(await mine(u.userId, 'DAILY_REVIEW')).toHaveLength(2);
    expect(await mine(u.userId, 'OVERDUE_REVIEW')).toHaveLength(1);
  });

  it('sends nothing on weekdays the user turned off, and validates the days', async () => {
    const weekday = at('12:00').getUTCDay();
    const u = await user({ dailyStudyTime: '06:00', reminderDays: [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== weekday) });
    expect((await u.call('get', '/me/settings').expect(200)).body.reminderDays).not.toContain(weekday);
    await tick(at('12:00'));
    expect(await mine(u.userId)).toHaveLength(0);
    await u.call('patch', '/me/settings').send({ reminderDays: [7] }).expect(400);
    await u.call('patch', '/me/settings').send({ reminderDays: [1, 1] }).expect(400);
    await u.call('patch', '/me/settings').send({ reminderDays: [weekday] }).expect(200);
    await tick(at('12:01'));
    expect(await mine(u.userId)).toHaveLength(1);
  });

  it('reminds before a streak ends and settles once the user reviews', async () => {
    const u = await user({ dailyStudyTime: null }, 0);
    // Two entries, due the day before yesterday and yesterday; reviewed on time → a 2-day streak
    const a = await vocabulary.create(u.userId, { category: 'expressions', term: `a ${randomUUID()}`, data: {}, tags: [] }, new Date(Date.now() - 3 * DAY));
    const b = await vocabulary.create(u.userId, { category: 'expressions', term: `b ${randomUUID()}`, data: {}, tags: [] }, new Date(Date.now() - 2 * DAY));
    await learning.submitReview({ userId: u.userId, entryId: a.id, outcome: 'remembered', idempotencyKey: randomUUID(), now: at('12:00', -2) });
    await learning.submitReview({ userId: u.userId, entryId: b.id, outcome: 'remembered', idempotencyKey: randomUUID(), now: at('12:00', -1) });
    await tick(at('20:59'));
    expect(await mine(u.userId, 'STREAK')).toHaveLength(0);
    await tick(at('21:00'));
    const [streak] = await mine(u.userId, 'STREAK');
    expect(streak).toMatchObject({ title: 'Keep your 2-day streak', link: '/review' });
    expect((await u.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 1 });
    const q = await learning.dailyQueue(u.userId, new Date());
    await learning.submitReview({ userId: u.userId, entryId: q.items[0]!.entryId, outcome: 'remembered', idempotencyKey: randomUUID(), now: new Date() });
    expect((await u.call('get', '/notifications/unread-count').expect(200)).body).toEqual({ count: 0 });
  });

  it('returns defaults, saves per-type channel choices, and rejects unknown types', async () => {
    const u = await user({ dailyStudyTime: '06:00' }, 0);
    const defaults = (await u.call('get', '/notifications/preferences').expect(200)).body;
    expect(defaults.emailAvailable).toBe(false);
    expect(defaults.types).toHaveLength(7);
    expect(defaults.types.find((t: { type: string }) => t.type === 'daily_review')).toEqual({ type: 'daily_review', inApp: true, push: true, email: false });
    expect(defaults.types.find((t: { type: string }) => t.type === 'daily_study')).toEqual({ type: 'daily_study', inApp: false, push: false, email: false });
    const saved = (await u.call('patch', '/notifications/preferences').send({ types: [{ type: 'daily_study', inApp: true, push: false, email: false }] }).expect(200)).body;
    expect(saved.types.find((t: { type: string }) => t.type === 'daily_study')).toMatchObject({ inApp: true });
    await u.call('patch', '/notifications/preferences').send({ types: [{ type: 'system', inApp: false, push: false, email: false }] }).expect(400);
    await u.call('patch', '/notifications/preferences').send({ types: [{ type: 'streak', inApp: true, push: true, email: true, extra: 1 }] }).expect(400);
    // Nothing due + the study nudge turned on → "add a word" reminder
    await tick(at('12:00'));
    expect((await mine(u.userId)).map((n) => [n.type, n.link])).toEqual([['DAILY_STUDY', '/notebook/new']]);
  });

  it('records a reminder with in-app off as hidden, and emails it only to a verified address', async () => {
    const u = await user({ dailyStudyTime: '06:00', interfaceLanguage: 'fa' });
    await u.call('patch', '/notifications/preferences').send({ types: [{ type: 'daily_review', inApp: false, push: false, email: true }] }).expect(200);
    await tick(at('12:00'));
    const [n] = await mine(u.userId);
    expect(n).toMatchObject({ type: 'DAILY_REVIEW' });
    expect(n!.dismissedAt).not.toBeNull();
    expect((await u.call('get', '/notifications').expect(200)).body).toEqual([]);
    const logs = await prisma.notificationLog.findMany({ where: { notificationId: n!.id } });
    expect(logs.map((l) => [l.channel, l.status]).sort()).toEqual([
      ['EMAIL', 'SKIPPED'],
      ['IN_APP', 'SKIPPED'],
    ]);

    const v = await user({ dailyStudyTime: '06:00', interfaceLanguage: 'fa' });
    await prisma.user.update({ where: { id: v.userId }, data: { emailVerifiedAt: new Date() } });
    expect((await v.call('get', '/notifications/preferences').expect(200)).body.emailAvailable).toBe(true);
    await v.call('patch', '/notifications/preferences').send({ types: [{ type: 'daily_review', inApp: true, push: true, email: true }] }).expect(200);
    await tick(at('12:00'));
    const mail = email.outbox.filter((m) => m.to === v.address && m.text.includes('/review')); // not the sign-up confirmation
    expect(mail).toHaveLength(1);
    expect(mail[0]!.subject).toBe('وقت مرور روزانه است');
    expect(mail[0]!.text).toContain('/review');
    expect(mail[0]!.text).toContain('/settings#notifications');
    const [m] = await mine(v.userId);
    expect(await prisma.notificationLog.count({ where: { notificationId: m!.id, channel: 'EMAIL', status: 'SENT' } })).toBe(1);
  });

  it('turning every channel off for a type stops it entirely', async () => {
    const u = await user({ dailyStudyTime: '06:00' });
    await u.call('patch', '/notifications/preferences').send({ types: [{ type: 'daily_review', inApp: false, push: false, email: false }] }).expect(200);
    await tick(at('08:00')); // daily slot open, overdue slot (09:00) not yet
    expect(await mine(u.userId)).toHaveLength(0);
  });

  it('announces milestones once, after the action that reached them', async () => {
    const u = await user({ dailyStudyTime: null }, 0);
    // 99 entries exist; the 100th, added through the API, reaches the milestone
    const category = await prisma.vocabularyCategory.findFirstOrThrow({ where: { slug: 'expressions' } });
    await prisma.vocabularyEntry.createMany({
      data: Array.from({ length: 99 }, (_, i) => ({ userId: u.userId, categoryId: category.id, term: `bulk ${i}`, termNormalized: `bulk ${i}`, data: {} })),
    });
    await u.call('post', '/vocabulary').send({ category: 'expressions', term: `hundredth ${randomUUID()}`, data: {}, tags: [] }).expect(201);
    await u.call('post', '/vocabulary').send({ category: 'expressions', term: `next ${randomUUID()}`, data: {}, tags: [] }).expect(201);
    const ms = await mine(u.userId, 'MILESTONE');
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ title: '100 entries in your notebook', dedupeKey: 'MILESTONE:entries_100', link: '/analytics' });

    const off = await user({ dailyStudyTime: null }, 0);
    await off.call('patch', '/notifications/preferences').send({ types: [{ type: 'milestone', inApp: false, push: false, email: false }] }).expect(200);
    expect(await notifications.checkMilestones(off.userId)).toBe(0);
  });
});
