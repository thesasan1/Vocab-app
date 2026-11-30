import { ConflictException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, type NotificationType } from '@prisma/client';
import { DEFAULT_CHANNEL_PREFS, NOTIFICATION_TYPES, type ChannelPrefs, type NotificationPreferencesInput } from '@vocab/shared';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { PUSH_SENDER, type PushPayload, type PushSender } from './push';
import { addDays, streaks } from '../analytics/stats';
import { EmailService } from '../email/email.service';
import { mailLang, renderNotificationMail } from '../email/templates';
import {
  OVERDUE_DELAY_MIN,
  OVERDUE_EVERY_DAYS,
  dailyStudyText,
  inQuietHours,
  localClock,
  milestoneText,
  overdueReminderText,
  pickReviewReminder,
  reachedMilestones,
  reminderSlots,
  reviewReminderText,
  streakReminderText,
} from './reminders';

type ConfigurableType = Exclude<NotificationType, 'SYSTEM'>;
const REVIEW_TYPES = ['DAILY_REVIEW', 'OVERDUE_REVIEW', 'ARCHIVE_REVIEW', 'RECOVERY_REVIEW'] as const;
const anyChannel = (p: ChannelPrefs) => p.inApp || p.push || p.email;

interface ReminderUser {
  userId: string;
  timezone: string;
  interfaceLanguage: string;
  dailyStudyTime: string | null;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  notificationsEnabled: boolean;
  reminderDays: number[];
}
import { AlertService } from '../common/alerts';

const INTERVAL_MS = 60_000;

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(NotificationsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly learning: LearningService,
    @Inject(ENV) private readonly env: Env,
    @Inject(PUSH_SENDER) private readonly push: PushSender,
    private readonly alerts: AlertService,
    private readonly email: EmailService,
  ) {}

  onModuleInit() {
    if (this.env.NODE_ENV === 'test' || !this.env.REMINDER_SCHEDULER) return;
    this.timer = setInterval(() => void this.runReminders().catch((e: Error) => {
        this.log.error(`Reminder run failed: ${e.message}`);
        this.alerts.notify('reminders', `Reminder run failed: ${e.name}: ${e.message.slice(0, 200)}`);
      }), INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * One scheduler tick (D-025, D-043). For each user with notifications on, works
   * out which of today's slots are due (review reminder, "still overdue",
   * streak), checks dedupe first so idle ticks stay cheap, and only then reads
   * the queue. Safe on several instances at once: the (user, dedupeKey) unique
   * index guarantees one notification per slot per day. (A session advisory lock
   * is not used: with a connection pool, lock and unlock can land on different
   * connections and leave the lock stuck. CI caught this.) Within one process,
   * overlapping ticks are skipped.
   */
  private running = false;

  async runReminders(now = new Date()): Promise<{ created: number }> {
    if (this.running) return { created: 0 };
    this.running = true;
    try {
      const candidates = await this.prisma.userSettings.findMany({
        where: { notificationsEnabled: true, user: { deletedAt: null } },
        select: {
          userId: true,
          timezone: true,
          interfaceLanguage: true,
          dailyStudyTime: true,
          quietHoursStart: true,
          quietHoursEnd: true,
          notificationsEnabled: true,
          reminderDays: true,
        },
      });
      let created = 0;
      for (const s of candidates) {
        try {
          created += await this.remindUser(s, now);
        } catch (e) {
          this.log.error(`Reminders for one user failed: ${(e as Error).message}`);
        }
      }
      return { created };
    } finally {
      this.running = false;
    }
  }

  private async remindUser(s: ReminderUser, now: Date): Promise<number> {
    const slots = reminderSlots(s, now);
    if (!slots.daily && !slots.overdue && !slots.streak) return 0;
    const day = slots.localDate;
    const keys = [`DAILY_REVIEW:${day}`, `DAILY_STUDY:${day}`, `OVERDUE_REVIEW:${day}`, `STREAK:${day}`];
    const sent = new Map(
      (await this.prisma.notification.findMany({ where: { userId: s.userId, dedupeKey: { in: keys } }, select: { dedupeKey: true, createdAt: true } })).map((n) => [n.dedupeKey, n.createdAt]),
    );
    const needDaily = slots.daily && !sent.has(keys[0]!) && !sent.has(keys[1]!);
    const needOverdue = slots.overdue && !sent.has(keys[2]!);
    const needStreak = slots.streak && !sent.has(keys[3]!);
    if (!needDaily && !needOverdue && !needStreak) return 0;

    const prefs = await this.preferences(s.userId);
    const on = (t: ConfigurableType) => anyChannel(prefs[t]);
    const queue = await this.learning.dailyQueue(s.userId, now);
    const c = queue.counts;
    let created = 0;
    let dailyNow = false;

    if (needDaily) {
      const type = pickReviewReminder({ total: c.total, recovery: c.recovery, active: c.active, archive: c.archive }, on);
      if (type) {
        const text = reviewReminderText(type, s.interfaceLanguage, { total: c.total, recovery: c.recovery, archive: c.archive });
        if (await this.deliver(s, prefs, { type, ...text, link: '/review', dedupeKey: keys[0]! }, now)) {
          created++;
          dailyNow = true;
        }
      } else if (c.total === 0 && on('DAILY_STUDY')) {
        if (await this.deliver(s, prefs, { type: 'DAILY_STUDY', ...dailyStudyText(s.interfaceLanguage), link: '/notebook/new', dedupeKey: keys[1]! }, now)) created++;
      }
    }

    const needsActivity = (needOverdue && c.overdue > 0 && on('OVERDUE_REVIEW')) || (needStreak && on('STREAK'));
    if (!needsActivity) return created;
    const reviewedToday = await this.reviewedOn(s.userId, day);

    if (needOverdue && c.overdue > 0 && on('OVERDUE_REVIEW') && !reviewedToday) {
      // Not right after the day's reminder (a late tick can make both due at once), and at most every other day.
      const dailyAt = sent.get(keys[0]!);
      const tooSoon = dailyNow || (dailyAt ? now.getTime() - dailyAt.getTime() < OVERDUE_DELAY_MIN * 60_000 : false);
      const recent = await this.prisma.notification.count({
        where: { userId: s.userId, type: 'OVERDUE_REVIEW', dedupeKey: { in: Array.from({ length: OVERDUE_EVERY_DAYS - 1 }, (_, i) => `OVERDUE_REVIEW:${addDays(day, -(i + 1))}`) } },
      });
      if (!tooSoon && recent === 0 && (await this.deliver(s, prefs, { type: 'OVERDUE_REVIEW', ...overdueReminderText(s.interfaceLanguage, c.overdue), link: '/review', dedupeKey: keys[2]! }, now))) created++;
    }

    if (needStreak && on('STREAK') && !reviewedToday) {
      const streak = await this.currentStreak(s.userId, day);
      if (streak >= 2 && (await this.deliver(s, prefs, { type: 'STREAK', ...streakReminderText(s.interfaceLanguage, streak), link: '/review', dedupeKey: keys[3]! }, now))) created++;
    }
    return created;
  }

  /**
   * Milestones (D-043), checked after the actions that can reach one: adding an
   * entry and submitting a review or mastery confirmation. Each milestone is
   * sent once per account. Never throws: a failure here must not fail the action.
   */
  async checkMilestones(userId: string, now = new Date()): Promise<number> {
    try {
      const s = await this.prisma.userSettings.findUnique({
        where: { userId },
        select: { userId: true, timezone: true, interfaceLanguage: true, dailyStudyTime: true, quietHoursStart: true, quietHoursEnd: true, notificationsEnabled: true, reminderDays: true },
      });
      if (!s?.notificationsEnabled) return 0;
      const prefs = await this.preferences(userId);
      if (!anyChannel(prefs.MILESTONE)) return 0;
      const today = localClock(now, s.timezone).date;
      const [entries, completedCycles, archived, streak, done] = await Promise.all([
        this.prisma.vocabularyEntry.count({ where: { userId, deletedAt: null } }),
        this.prisma.learningCycle.count({ where: { userId, kind: 'ACTIVE', status: 'COMPLETED' } }),
        this.prisma.learningCycle.count({ where: { userId, kind: 'ARCHIVE' } }),
        this.currentStreak(userId, today),
        this.prisma.notification.findMany({ where: { userId, type: 'MILESTONE' }, select: { dedupeKey: true } }),
      ]);
      const have = new Set(done.map((d) => d.dedupeKey));
      let created = 0;
      for (const key of reachedMilestones({ entries, completedCycles, archived, streak })) {
        const dedupeKey = `MILESTONE:${key}`;
        if (have.has(dedupeKey)) continue;
        if (await this.deliver(s, prefs, { type: 'MILESTONE', ...milestoneText(key, s.interfaceLanguage), link: '/analytics', dedupeKey }, now)) created++;
      }
      return created;
    } catch (e) {
      this.log.error(`Milestone check failed: ${(e as Error).message}`);
      return 0;
    }
  }

  /** The user's per-type channel choices, with defaults for anything never set. */
  async preferences(userId: string): Promise<Record<ConfigurableType, ChannelPrefs>> {
    const rows = await this.prisma.notificationPreference.findMany({ where: { userId } });
    const out = Object.fromEntries(NOTIFICATION_TYPES.map((k) => [k.toUpperCase(), { ...DEFAULT_CHANNEL_PREFS[k] }])) as Record<ConfigurableType, ChannelPrefs>;
    for (const r of rows) {
      if (r.type === 'SYSTEM') continue;
      const p = out[r.type];
      if (r.channel === 'IN_APP') p.inApp = r.enabled;
      else if (r.channel === 'PUSH') p.push = r.enabled;
      else p.email = r.enabled;
    }
    return out;
  }

  async getPreferences(userId: string) {
    const [prefs, user] = await Promise.all([this.preferences(userId), this.prisma.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } })]);
    return {
      types: NOTIFICATION_TYPES.map((k) => ({ type: k, ...prefs[k.toUpperCase() as ConfigurableType] })),
      emailAvailable: !!user?.emailVerifiedAt,
      pushAvailable: this.push.enabled,
    };
  }

  async setPreferences(userId: string, body: NotificationPreferencesInput) {
    await this.prisma.$transaction(
      body.types.flatMap((t) => {
        const type = t.type.toUpperCase() as ConfigurableType;
        return (
          [
            ['IN_APP', t.inApp],
            ['PUSH', t.push],
            ['EMAIL', t.email],
          ] as const
        ).map(([channel, enabled]) =>
          this.prisma.notificationPreference.upsert({ where: { userId_type_channel: { userId, type, channel } }, create: { userId, type, channel, enabled }, update: { enabled } }),
        );
      }),
    );
    return this.getPreferences(userId);
  }

  /**
   * Creates one notification and sends it on the channels the user chose. In-app
   * off still records it (hidden), so dedupe and the delivery log work. Push and
   * email wait for quiet hours to end only for scheduled reminders, which are
   * never created during them; event-driven ones (milestones) skip push and email
   * in quiet hours and stay in the app. Returns false when another instance won the race.
   */
  private async deliver(
    s: ReminderUser,
    prefs: Record<ConfigurableType, ChannelPrefs>,
    n: { type: ConfigurableType; title: string; body: string; link: string; dedupeKey: string },
    now: Date,
  ): Promise<boolean> {
    const p = prefs[n.type];
    if (!anyChannel(p)) return false;
    const quiet = inQuietHours(localClock(now, s.timezone).minutes, s.quietHoursStart, s.quietHoursEnd);
    let row: { id: string };
    try {
      row = await this.prisma.notification.create({
        data: {
          userId: s.userId,
          type: n.type,
          title: n.title,
          body: n.body,
          link: n.link,
          dedupeKey: n.dedupeKey,
          createdAt: now,
          dismissedAt: p.inApp ? null : now,
          readAt: p.inApp ? null : now,
          deliveries: { create: { channel: 'IN_APP', status: p.inApp ? 'SENT' : 'SKIPPED' } },
        },
        select: { id: true },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false; // another instance won the race
      throw e;
    }
    if (p.push) {
      if (quiet) await this.prisma.notificationLog.create({ data: { notificationId: row.id, channel: 'PUSH', status: 'SKIPPED', error: 'quiet hours' } });
      else await this.deliverPush(s.userId, row.id, { title: n.title, body: n.body, link: n.link, tag: n.dedupeKey });
    }
    if (p.email) await this.deliverEmail(s, row.id, n, quiet);
    return true;
  }

  private async deliverEmail(s: ReminderUser, notificationId: string, n: { title: string; body: string; link: string }, quiet: boolean) {
    const log = (status: 'SENT' | 'FAILED' | 'SKIPPED', error: string | null = null) => this.prisma.notificationLog.create({ data: { notificationId, channel: 'EMAIL', status, error } });
    if (quiet) return log('SKIPPED', 'quiet hours');
    const user = await this.prisma.user.findUnique({ where: { id: s.userId }, select: { email: true, emailVerifiedAt: true } });
    if (!user?.emailVerifiedAt) return log('SKIPPED', 'email not verified');
    const mail = renderNotificationMail(mailLang(s.interfaceLanguage), n.title, n.body, new URL(n.link, this.env.WEB_ORIGIN).toString(), new URL('/settings#notifications', this.env.WEB_ORIGIN).toString());
    try {
      await this.email.send({ to: user.email, ...mail });
      return log('SENT');
    } catch (e) {
      return log('FAILED', (e as Error).message.slice(0, 500));
    }
  }

  private async reviewedOn(userId: string, day: string): Promise<boolean> {
    return (await this.prisma.reviewAttempt.count({ where: { userId, reviewedOn: new Date(`${day}T00:00:00Z`) } })) > 0;
  }

  /** Consecutive local days with a review, ending today or yesterday (same rule as analytics). */
  private async currentStreak(userId: string, today: string): Promise<number> {
    const since = new Date(`${addDays(today, -400)}T00:00:00Z`);
    const days = await this.prisma.reviewAttempt.findMany({ where: { userId, reviewedOn: { gte: since } }, distinct: ['reviewedOn'], select: { reviewedOn: true } });
    return streaks(days.map((d) => d.reviewedOn.toISOString().slice(0, 10)), today).current;
  }

  pushConfig() {
    return { enabled: this.push.enabled, publicKey: this.push.publicKey };
  }

  /** Stores (or moves to this user) a browser's push subscription. One row per endpoint. */
  async subscribe(userId: string, body: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string) {
    if (!this.push.enabled) throw new ConflictException({ code: 'PUSH_DISABLED', message: 'Push notifications are not configured on this server' });
    const data = { userId, p256dh: body.keys.p256dh, auth: body.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null, revokedAt: null };
    const row = await this.prisma.pushSubscription.upsert({ where: { endpoint: body.endpoint }, create: { endpoint: body.endpoint, ...data }, update: data });
    return { id: row.id };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.updateMany({ where: { userId, endpoint, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async sendTestPush(userId: string) {
    if (!this.push.enabled) throw new ConflictException({ code: 'PUSH_DISABLED', message: 'Push notifications are not configured on this server' });
    const lang = (await this.prisma.userSettings.findUnique({ where: { userId }, select: { interfaceLanguage: true } }))?.interfaceLanguage;
    const payload: PushPayload =
      lang === 'fa'
        ? { title: 'اعلان آزمایشی', body: 'اعلان‌های Vocab روی این دستگاه کار می‌کنند.', link: '/notifications', tag: 'test' }
        : { title: 'Test notification', body: 'Vocab notifications work on this device.', link: '/notifications', tag: 'test' };
    return { sent: await this.deliverPush(userId, null, payload) };
  }

  /**
   * Pushes to every active subscription of the user. Gone subscriptions
   * (404/410) are revoked; every attempt is logged when tied to a notification.
   */
  private async deliverPush(userId: string, notificationId: string | null, payload: PushPayload): Promise<number> {
    if (!this.push.enabled) return 0;
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId, revokedAt: null } });
    let sent = 0;
    for (const sub of subs) {
      let status: number;
      let error: string | null = null;
      try {
        status = await this.push.send(sub, payload);
      } catch (e) {
        status = 0;
        error = (e as Error).message.slice(0, 500);
      }
      const ok = status >= 200 && status < 300;
      if (ok) sent++;
      if (status === 404 || status === 410) await this.prisma.pushSubscription.update({ where: { id: sub.id }, data: { revokedAt: new Date() } });
      else if (ok) await this.prisma.pushSubscription.update({ where: { id: sub.id }, data: { lastUsedAt: new Date() } });
      if (notificationId) await this.prisma.notificationLog.create({ data: { notificationId, channel: 'PUSH', status: ok ? 'SENT' : 'FAILED', error: ok ? null : (error ?? `HTTP ${status}`) } });
    }
    return sent;
  }

  /**
   * Reminders go stale (D-032, D-043): once today's reviews are done, any
   * review reminder still unread is marked read; once the user reviewed today,
   * the streak reminder is too. Cheap when there's nothing to settle.
   */
  private async settleStale(userId: string) {
    const pending = await this.prisma.notification.findMany({ where: { userId, type: { in: [...REVIEW_TYPES, 'STREAK'] }, readAt: null, dismissedAt: null }, select: { id: true, type: true } });
    if (pending.length === 0) return;
    const now = new Date();
    const stale: string[] = [];
    if (pending.some((p) => p.type !== 'STREAK') && (await this.learning.dailyQueue(userId, now)).counts.total === 0) stale.push(...pending.filter((p) => p.type !== 'STREAK').map((p) => p.id));
    if (pending.some((p) => p.type === 'STREAK')) {
      const today = localClock(now, await this.learning.timezoneFor(userId)).date;
      if (await this.reviewedOn(userId, today)) stale.push(...pending.filter((p) => p.type === 'STREAK').map((p) => p.id));
    }
    if (stale.length) await this.prisma.notification.updateMany({ where: { id: { in: stale }, readAt: null }, data: { readAt: now } });
  }

  async list(userId: string, limit = 50) {
    await this.settleStale(userId);
    const rows = await this.prisma.notification.findMany({ where: { userId, dismissedAt: null }, orderBy: { createdAt: 'desc' }, take: limit });
    return rows.map((n) => ({ id: n.id, type: n.type.toLowerCase(), title: n.title, body: n.body, link: n.link, read: n.readAt !== null, createdAt: n.createdAt.toISOString() }));
  }

  async unreadCount(userId: string) {
    await this.settleStale(userId);
    return { count: await this.prisma.notification.count({ where: { userId, readAt: null, dismissedAt: null } }) };
  }

  async markRead(userId: string, id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, userId }, data: { readAt: new Date() } });
    if (r.count === 0) throw new NotFoundException({ code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found' });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  async dismiss(userId: string, id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, userId }, data: { dismissedAt: new Date(), readAt: new Date() } });
    if (r.count === 0) throw new NotFoundException({ code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found' });
  }
}
