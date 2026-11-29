import { Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { dailyReminderDue, dailyReminderText } from './reminders';

const INTERVAL_MS = 60_000;

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(NotificationsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly learning: LearningService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    if (this.env.NODE_ENV === 'test' || !this.env.REMINDER_SCHEDULER) return;
    this.timer = setInterval(() => void this.runReminders().catch((e: Error) => this.log.error(`Reminder run failed: ${e.message}`)), INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * One scheduler tick: creates today's review reminder for every user whose
   * local reminder time has passed (outside quiet hours) and who has items due.
   * Safe to run on several instances at once: an advisory lock skips
   * overlapping runs, and the (user, dedupeKey) unique index guarantees one per day.
   */
  async runReminders(now = new Date()): Promise<{ created: number }> {
    const locked = await this.prisma.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_lock(hashtext('reminders')) AS ok`;
    if (!locked[0]?.ok) return { created: 0 };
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
          await this.prisma.notification.create({
            data: { userId: s.userId, type: 'DAILY_REVIEW', ...text, link: '/review', dedupeKey, deliveries: { create: { channel: 'IN_APP', status: 'SENT' } } },
          });
          created++;
        } catch (e) {
          if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e; // another instance won the race
        }
      }
      return { created };
    } finally {
      await this.prisma.$queryRaw`SELECT pg_advisory_unlock(hashtext('reminders'))`;
    }
  }

  async list(userId: string, limit = 50) {
    const rows = await this.prisma.notification.findMany({ where: { userId, dismissedAt: null }, orderBy: { createdAt: 'desc' }, take: limit });
    return rows.map((n) => ({ id: n.id, type: n.type.toLowerCase(), title: n.title, body: n.body, link: n.link, read: n.readAt !== null, createdAt: n.createdAt.toISOString() }));
  }

  async unreadCount(userId: string) {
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
