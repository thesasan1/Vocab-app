import { ConflictException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { PUSH_SENDER, type PushPayload, type PushSender } from './push';
import { dailyReminderDue, dailyReminderText } from './reminders';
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
  ) {}

  onModuleInit() {
    if (this.env.NODE_ENV === 'test' || !this.env.REMINDER_SCHEDULER) return;
    this.timer = setInterval(() => void this.runReminders().catch((e: Error) => {
        this.log.error(`Reminder run failed: ${e.message}`);
        this.alerts.notify('reminders', `Daily reminder run failed: ${e.name}: ${e.message.slice(0, 200)}`);
      }), INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * One scheduler tick: creates today's review reminder for every user whose
   * local reminder time has passed (outside quiet hours) and who has items due.
   * Safe to run on several instances at once: the (user, dedupeKey) unique
   * index guarantees one reminder per day. (A session advisory lock is not
   * used: with a connection pool, lock and unlock can land on different
   * connections and leave the lock stuck. CI caught this.) Within one process,
   * overlapping ticks are skipped.
   */
  private running = false;

  async runReminders(now = new Date()): Promise<{ created: number }> {
    if (this.running) return { created: 0 };
    this.running = true;
    try {
      const candidates = await this.prisma.userSettings.findMany({
        where: { notificationsEnabled: true, dailyStudyTime: { not: null }, user: { deletedAt: null } },
        select: { userId: true, timezone: true, interfaceLanguage: true, dailyStudyTime: true, quietHoursStart: true, quietHoursEnd: true, notificationsEnabled: true },
      });
      let created = 0;
      for (const s of candidates) {
        const { due, localDate } = dailyReminderDue(s, now);
        if (!due) continue;
        const dedupeKey = `DAILY_REVIEW:${localDate}`;
        if (await this.prisma.notification.findUnique({ where: { userId_dedupeKey: { userId: s.userId, dedupeKey } }, select: { id: true } })) continue;
        const queue = await this.learning.dailyQueue(s.userId, now);
        if (queue.counts.total === 0) continue;
        const text = dailyReminderText(s.interfaceLanguage, queue.counts.total);
        try {
          const n = await this.prisma.notification.create({
            data: { userId: s.userId, type: 'DAILY_REVIEW', ...text, link: '/review', dedupeKey, deliveries: { create: { channel: 'IN_APP', status: 'SENT' } } },
          });
          created++;
          await this.deliverPush(s.userId, n.id, { ...text, link: '/review', tag: dedupeKey });
        } catch (e) {
          if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e; // another instance won the race
        }
      }
      return { created };
    } finally {
      this.running = false;
    }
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
   * Once today's reviews are done, today's "time for your review" reminder is stale:
   * mark it read so the badge doesn't nag (D-032). Cheap when there's nothing to settle.
   */
  private async settleDailyReview(userId: string) {
    const pending = await this.prisma.notification.findFirst({ where: { userId, type: 'DAILY_REVIEW', readAt: null, dismissedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, dedupeKey: true } });
    if (!pending) return;
    const queue = await this.learning.dailyQueue(userId, new Date());
    if (queue.counts.total > 0) return;
    await this.prisma.notification.updateMany({ where: { userId, type: 'DAILY_REVIEW', readAt: null }, data: { readAt: new Date() } });
  }

  async list(userId: string, limit = 50) {
    await this.settleDailyReview(userId);
    const rows = await this.prisma.notification.findMany({ where: { userId, dismissedAt: null }, orderBy: { createdAt: 'desc' }, take: limit });
    return rows.map((n) => ({ id: n.id, type: n.type.toLowerCase(), title: n.title, body: n.body, link: n.link, read: n.readAt !== null, createdAt: n.createdAt.toISOString() }));
  }

  async unreadCount(userId: string) {
    await this.settleDailyReview(userId);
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
