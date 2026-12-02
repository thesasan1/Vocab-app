'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { CategoryBadge, StatusBadge } from '@/components/entry-badges';
import { Card } from '@/components/ui/card';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { dueLabel, entrySummary, type Entry } from '@/lib/vocabulary';

const MONOGRAM: Record<Entry['category'], string> = {
  expressions: 'bg-accent-soft text-accent-soft-foreground',
  phrasal_verbs: 'bg-success-soft text-success',
  common_mistakes: 'bg-warning-soft text-warning',
};

/** One notebook entry as a tappable card. `action` sits beside the card (outside the link). */
export function EntryRow({ entry, today, action }: { entry: Entry; today: string; action?: ReactNode }) {
  const { t, fmt, dir } = useI18n();
  /** Mixed-direction text aligns with the page, whatever its own direction. */
  const align = dir === 'rtl' ? 'text-right' : 'text-left';
  const summary = entrySummary(entry);
  const r = entry.nextReview;
  const card = (
    <Link href={`/notebook/${entry.id}`} className="block min-w-0 flex-1 rounded-(--radius-card) focus-visible:outline-offset-4">
      <Card className="flex items-start gap-3.5 p-4 transition-[border-color,transform,box-shadow] duration-150 hover:border-accent/40 hover:shadow-lg active:scale-[0.99]">
        <span aria-hidden dir="ltr" className={cn('grid size-11 shrink-0 place-items-center rounded-2xl text-lg font-bold uppercase', MONOGRAM[entry.category])}>
          {entry.term.trim().charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <p dir="ltr" className={cn('truncate text-[16px] font-semibold', align)}>
            {entry.term}
          </p>
          {summary && (
            <p dir={summary.fa ? 'rtl' : 'auto'} lang={summary.fa ? 'fa' : undefined} className={cn('mt-0.5 truncate text-sm text-muted-foreground', align)}>
              {summary.text}
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={entry.category} />
            <StatusBadge status={entry.status} />
            {entry.tags.slice(0, 3).map((t) => (
              <span key={t} className="text-xs text-muted-foreground">
                #{t}
              </span>
            ))}
          </div>
        </div>
        {r && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', r.isOverdue ? 'bg-warning-soft text-warning' : r.isDue ? 'bg-accent-soft text-accent-soft-foreground' : 'text-muted-foreground')}>{dueLabel(r, today, t, fmt)}</span>}
      </Card>
    </Link>
  );
  if (!action) return card;
  return (
    <div className="flex items-center gap-2">
      {card}
      {action}
    </div>
  );
}

