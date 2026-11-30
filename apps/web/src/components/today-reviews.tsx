'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { CategoryBadge } from '@/components/entry-badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useI18n } from '@/lib/i18n';
import type { TodayQueue } from '@/lib/review';

const SHOW = 5;

/** The words due today, so the learner sees what's waiting before starting (answers stay hidden). */
export function TodayReviews({ queue, className }: { queue: TodayQueue; className?: string }) {
  const { t } = useI18n();
  if (queue.items.length === 0) return null;
  const shown = queue.items.slice(0, SHOW);
  const more = queue.items.length - shown.length;
  return (
    <Card className={className} data-testid="today-reviews">
      <div className="flex items-center justify-between gap-3 p-5 pb-2">
        <h2 className="font-semibold">{t.dashboard.todayTitle}</h2>
        <Button asChild size="sm" variant="ghost">
          <Link href="/review">
            {t.dashboard.reviewAll} <ArrowRight className="rtl:rotate-180" aria-hidden />
          </Link>
        </Button>
      </div>
      <ul className="divide-y px-5 pb-3">
        {shown.map((c) => (
          <li key={`${c.entryId}-${c.cycleKind}`} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <bdi dir="ltr" lang="en" className="block truncate font-medium">
                {c.term}
              </bdi>
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <CategoryBadge category={c.category} />
              </span>
            </span>
            <Badge tone={c.bucket === 'recovery' || c.daysOverdue > 0 ? 'warning' : c.cycleKind === 'archive' ? 'neutral' : 'accent'}>{t.review.buckets[c.bucket]}</Badge>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="px-5 pb-4 text-sm text-muted-foreground">{t.dashboard.moreToReview(more)}</p>}
    </Card>
  );
}
