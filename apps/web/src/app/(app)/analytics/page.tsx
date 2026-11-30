'use client';

import { BarChart3, Flame } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ActivityChart } from '@/components/activity-chart';
import { CategoryBadge } from '@/components/entry-badges';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { Activity, Summary } from '@/lib/analytics';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { STATUS_TONE } from '@/lib/vocabulary';
import { ENTRY_STATUSES } from '@vocab/shared';

export default function AnalyticsPage() {
  const { api } = useAuth();
  const { t, fmt, dir } = useI18n();
  const [data, setData] = useState<{ s: Summary; a: Activity } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([api.request<Summary>('/analytics/summary'), api.request<Activity>('/analytics/activity?days=30')]).then(
      ([s, a]) => setData({ s, a }),
      (e: unknown) => setError(errorMessage(e, t)),
    );
  }, [api, t]);
  useEffect(load, [load]);

  const header = <PageHeader title={t.nav.analytics} description={t.stats.subtitle} />;
  if (error)
    return (
      <>
        {header}
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={load}>
            {t.common.tryAgain}
          </Button>
        </div>
      </>
    );
  if (!data)
    return (
      <>
        {header}
        <div className="grid gap-4 sm:grid-cols-3" aria-busy>
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-56 sm:col-span-3" />
        </div>
      </>
    );

  const { s, a } = data;
  if (s.entries.total === 0 && s.last30.reviews === 0 && s.streak.longest === 0)
    return (
      <>
        {header}
        <Card className="flex flex-col items-center px-6 py-14 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
            <BarChart3 className="size-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold">{t.stats.emptyTitle}</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{t.stats.emptyBody}</p>
          <Button asChild className="mt-6">
            <Link href="/notebook/new">{t.common.quickAdd}</Link>
          </Button>
        </Card>
      </>
    );

  return (
    <>
      {header}
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label={t.stats.streak} value={t.stats.streakDays(s.streak.current)} sub={t.stats.longest(s.streak.longest)} icon={<Flame className="size-4 text-warning" aria-hidden />} testId="streak" />
        <Tile label={t.stats.reviews30} value={fmt.num(s.last30.reviews)} sub={`${t.outcomes.forgotten}: ${fmt.num(s.last30.forgotten)}`} testId="reviews30" />
        <Tile label={t.stats.retention30} value={s.last30.retention === null ? '—' : `${fmt.num(s.last30.retention)}%`} sub={t.stats.retentionHint} testId="retention" />
      </div>

      <Card className="mt-4 p-5 sm:p-6">
        <h2 className="mb-4 font-semibold">{t.stats.activity}</h2>
        <ActivityChart data={a.days} />
      </Card>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card className="p-5 sm:p-6" data-testid="by-category">
          <h2 className="mb-4 font-semibold">{t.stats.byCategory}</h2>
          <ul className="space-y-4">
            {s.retentionByCategory.map((c) => (
              <li key={c.category}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span>{t.categories[c.category].name}</span>
                  <span className="tabular-nums text-muted-foreground">{c.retention === null ? t.stats.noReviewsYet : `${fmt.num(c.retention)}%`}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div className={cn('h-full rounded-full bg-accent', dir === 'rtl' && 'ms-auto')} style={{ width: `${c.retention ?? 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <h3 className="mb-3 mt-6 text-sm font-semibold">{t.stats.byStatus}</h3>
          <dl className="grid grid-cols-3 gap-2">
            {ENTRY_STATUSES.map((st) => (
              <div key={st} className={cn('rounded-xl bg-surface-2 px-3 py-2', !s.entries.byStatus[st] && 'text-muted-foreground')}>
                <dt className="text-xs text-muted-foreground">{t.status[st]}</dt>
                <dd className={cn('text-lg font-semibold tabular-nums', STATUS_TONE[st] === 'success' && 'text-success', STATUS_TONE[st] === 'warning' && 'text-warning')}>{fmt.num(s.entries.byStatus[st] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card className="p-5 sm:p-6" data-testid="hardest">
          <h2 className="font-semibold">{t.stats.hardest}</h2>
          <p className="mb-3 text-sm text-muted-foreground">{t.stats.hardestHint}</p>
          {s.hardest.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.stats.noHardest}</p>
          ) : (
            <ol className="divide-y">
              {s.hardest.map((h) => (
                <li key={h.entryId}>
                  <Link href={`/notebook/${h.entryId}`} className="flex items-center justify-between gap-3 py-3 hover:text-accent">
                    <span className="min-w-0">
                      <bdi dir="ltr" className="block truncate font-medium">
                        {h.term}
                      </bdi>
                      <span className="text-xs text-muted-foreground">
                        {t.stats.forgottenTimes(h.forgotten)} · {t.stats.difficultTimes(h.difficult)}
                      </span>
                    </span>
                    <CategoryBadge category={h.category} />
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}

function Tile({ label, value, sub, icon, testId }: { label: string; value: string; sub?: string; icon?: React.ReactNode; testId: string }) {
  return (
    <Card className="p-5" data-testid={testId}>
      <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}
