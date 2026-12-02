import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PLAN_LIMIT_CODE, PLAN_LIMITS, TRIAL_DAYS, type BillingState, type PlanLimitKind, type Tier } from '@vocab/shared';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 24 * 60 * 60 * 1000;
type Db = PrismaService | Prisma.TransactionClient;

/** Plans, trial and limits (D-048). */
@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  /** The user's plan row, created with a fresh trial the first time it is needed. */
  private async subscription(userId: string, now: Date, db: Db = this.prisma) {
    const found = await db.subscription.findUnique({ where: { userId } });
    if (found) return found;
    return db.subscription.upsert({
      where: { userId },
      update: {},
      create: { userId, trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * DAY) },
    });
  }

  async tier(userId: string, now = new Date(), db: Db = this.prisma): Promise<{ tier: Tier; inTrial: boolean; trialEndsAt: Date; proUntil: Date | null }> {
    const s = await this.subscription(userId, now, db);
    const paid = s.proUntil !== null && s.proUntil > now;
    const inTrial = !paid && s.trialEndsAt > now;
    return { tier: paid || inTrial ? 'pro' : 'free', inTrial, trialEndsAt: s.trialEndsAt, proUntil: s.proUntil };
  }

  async state(userId: string, now = new Date()): Promise<BillingState> {
    const t = await this.tier(userId, now);
    const [entries, aiLast24h] = await Promise.all([this.entryCount(userId), this.aiCount(userId, now)]);
    return {
      tier: t.tier,
      inTrial: t.inTrial,
      trialEndsAt: t.trialEndsAt.toISOString(),
      proUntil: t.proUntil?.toISOString() ?? null,
      limits: PLAN_LIMITS[t.tier],
      usage: { entries, aiLast24h },
    };
  }

  /** Throws 402 PLAN_LIMIT when the notebook is full for the user's plan. Run inside the create transaction. */
  async assertCanAddEntry(userId: string, now: Date, db: Db = this.prisma) {
    const { tier } = await this.tier(userId, now, db);
    const max = PLAN_LIMITS[tier].maxEntries;
    if (max === null) return;
    if ((await this.entryCount(userId, db)) >= max) throw limitError('entries', max);
  }

  /** Throws 402 PLAN_LIMIT when the user has used their AI requests for the last 24 hours. */
  async assertCanUseAi(userId: string, now: Date) {
    const { tier } = await this.tier(userId, now);
    const max = PLAN_LIMITS[tier].aiPerDay;
    if ((await this.aiCount(userId, now)) >= max) throw limitError('ai', max);
  }

  private entryCount(userId: string, db: Db = this.prisma) {
    return db.vocabularyEntry.count({ where: { userId, deletedAt: null } });
  }

  private aiCount(userId: string, now: Date) {
    return this.prisma.aIRequest.count({ where: { userId, createdAt: { gte: new Date(now.getTime() - DAY) } } });
  }
}

function limitError(kind: PlanLimitKind, limit: number) {
  const message = kind === 'entries' ? `Your plan holds up to ${limit} words. Upgrade to Pro to add more.` : `Your plan includes ${limit} AI requests a day. Upgrade to Pro for more.`;
  return new HttpException({ code: PLAN_LIMIT_CODE, message, details: { kind, limit } }, HttpStatus.PAYMENT_REQUIRED);
}
