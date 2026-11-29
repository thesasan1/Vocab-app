import { Injectable } from '@nestjs/common';
import { toLocalDate } from '@vocab/learning-engine';
import { LearningService } from '../learning/learning.service';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, fillActivity, retention, streaks } from './stats';

const toDbDate = (d: string) => new Date(`${d}T00:00:00Z`);

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly learning: LearningService,
  ) {}

  private async today(userId: string, now: Date) {
    return toLocalDate(now, await this.learning.timezoneFor(userId));
  }

  /** Headline numbers for the dashboard and analytics page. All scoped to the user; deleted entries excluded. */
  async summary(userId: string, now = new Date()) {
    const today = await this.today(userId, now);
    const since30 = toDbDate(addDays(today, -29));
    const live = { userId, deletedAt: null } as const;

    const [days, byStatus, byCategoryRaw, outcomes30, byCategoryOutcome, hardRaw, queue] = await Promise.all([
      this.prisma.reviewAttempt.findMany({ where: { userId }, distinct: ['reviewedOn'], select: { reviewedOn: true } }),
      this.prisma.vocabularyEntry.groupBy({ by: ['status'], where: live, _count: { _all: true } }),
      this.prisma.vocabularyEntry.groupBy({ by: ['categoryId'], where: live, _count: { _all: true } }),
      this.prisma.reviewAttempt.groupBy({ by: ['outcome'], where: { userId, reviewedOn: { gte: since30 }, entry: { deletedAt: null } }, _count: { _all: true } }),
      this.prisma.$queryRaw<{ slug: string; outcome: string; count: bigint }[]>`
        SELECT c.slug, a.outcome::text AS outcome, COUNT(*) AS count
        FROM "ReviewAttempt" a JOIN "VocabularyEntry" e ON e.id = a."entryId" JOIN "VocabularyCategory" c ON c.id = e."categoryId"
        WHERE a."userId" = ${userId}::uuid AND e."deletedAt" IS NULL
        GROUP BY c.slug, a.outcome`,
      this.prisma.$queryRaw<{ id: string; term: string; slug: string; forgotten: bigint; difficult: bigint }[]>`
        SELECT e.id, e.term, c.slug,
          COUNT(*) FILTER (WHERE a.outcome = 'FORGOTTEN') AS forgotten,
          COUNT(*) FILTER (WHERE a.outcome = 'DIFFICULT') AS difficult
        FROM "ReviewAttempt" a JOIN "VocabularyEntry" e ON e.id = a."entryId" JOIN "VocabularyCategory" c ON c.id = e."categoryId"
        WHERE a."userId" = ${userId}::uuid AND e."deletedAt" IS NULL AND a.outcome IN ('FORGOTTEN', 'DIFFICULT')
        GROUP BY e.id, e.term, c.slug
        ORDER BY COUNT(*) FILTER (WHERE a.outcome = 'FORGOTTEN') * 2 + COUNT(*) FILTER (WHERE a.outcome = 'DIFFICULT') DESC, e.term
        LIMIT 5`,
      this.learning.dailyQueue(userId, now),
    ]);

    const categories = await this.prisma.vocabularyCategory.findMany({ select: { id: true, slug: true } });
    const slugOf = new Map(categories.map((c) => [c.id, c.slug]));
    const count = (o: string) => outcomes30.find((x) => x.outcome === o)?._count._all ?? 0;
    const r30 = { remembered: count('REMEMBERED'), difficult: count('DIFFICULT'), forgotten: count('FORGOTTEN') };
    const statusCounts = Object.fromEntries(byStatus.map((s) => [s.status.toLowerCase(), s._count._all]));

    const perCategory = new Map<string, { remembered: number; difficult: number; forgotten: number }>();
    for (const c of categories) perCategory.set(c.slug, { remembered: 0, difficult: 0, forgotten: 0 });
    for (const row of byCategoryOutcome) {
      const k = row.outcome.toLowerCase() as 'remembered' | 'difficult' | 'forgotten';
      const p = perCategory.get(row.slug);
      if (p) p[k] += Number(row.count);
    }

    return {
      today,
      streak: streaks(days.map((d) => d.reviewedOn.toISOString().slice(0, 10)), today),
      entries: {
        total: byStatus.reduce((n, s) => n + s._count._all, 0),
        byStatus: statusCounts,
        byCategory: Object.fromEntries(byCategoryRaw.map((c) => [slugOf.get(c.categoryId) ?? c.categoryId, c._count._all])),
      },
      last30: { reviews: r30.remembered + r30.difficult + r30.forgotten, ...r30, retention: retention(r30.remembered, r30.difficult, r30.forgotten) },
      retentionByCategory: [...perCategory.entries()].map(([category, v]) => ({ category, attempts: v.remembered + v.difficult + v.forgotten, retention: retention(v.remembered, v.difficult, v.forgotten) })),
      hardest: hardRaw.map((h) => ({ entryId: h.id, term: h.term, category: h.slug, forgotten: Number(h.forgotten), difficult: Number(h.difficult) })),
      dueToday: queue.counts.total,
    };
  }

  /** Reviews per day (by outcome) for the last `days` local days, oldest first. */
  async activity(userId: string, days: number, now = new Date()) {
    const today = await this.today(userId, now);
    const rows = await this.prisma.reviewAttempt.groupBy({
      by: ['reviewedOn', 'outcome'],
      where: { userId, reviewedOn: { gte: toDbDate(addDays(today, -(days - 1))) } },
      _count: { _all: true },
    });
    return { today, days: fillActivity(rows.map((r) => ({ day: r.reviewedOn.toISOString().slice(0, 10), outcome: r.outcome, count: r._count._all })), today, days) };
  }
}
