'use client';

import { ArrowRight, BookOpen, CheckCircle2, Plus, Repeat2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { MasteryReady } from '@/components/mastery-ready';
import { StreakCard } from '@/components/streak-card';
import { DashboardInbox } from '@/components/dashboard-inbox';
import { TodayReviews } from '@/components/today-reviews';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import type { TodayQueue } from '@/lib/review';
import { cn } from '@/lib/utils';


function dayPart(): 'morning' | 'afternoon' | 'evening' {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}

export default function DashboardPage() {
  const { api, user } = useAuth();
  const { t, fmt } = useI18n();
  const [queue, setQueue] = useState<TodayQueue | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.request<TodayQueue>('/reviews/today').then(setQueue, (e: unknown) => setError(errorMessage(e, t)));
  }, [api, t]);
  useEffect(load, [load]);

  const first = user?.name?.split(' ')[0];
  return (
    <>
      <PageHeader title={t.dashboard.greeting(dayPart(), first)} description={t.dashboard.subtitle} />
      {user && !user.emailVerified && <VerifyBanner />}

      <div className="grid gap-4 md:grid-cols-5">
        <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-accent to-[color-mix(in_oklch,var(--accent)_70%,oklch(0.45_0.2_300))] p-6 text-accent-foreground md:col-span-3" data-testid="review-hero">
          {/* Soft decorative glow; purely visual. */}
          <span aria-hidden className="pointer-events-none absolute -end-16 -top-20 size-56 rounded-full bg-white/15 blur-2xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-24 -start-10 size-48 rounded-full bg-black/10 blur-2xl" />
          <div className="relative flex items-center gap-2 text-sm font-medium">
            <Repeat2 className="size-4" aria-hidden /> {t.nav.review}
          </div>
          {error ? (
            <div className="relative mt-4 space-y-3">
              <Alert tone="error">{error}</Alert>
              <Button variant="secondary" onClick={load}>
                {t.common.tryAgain}
              </Button>
            </div>
          ) : !queue ? (
            <div className="relative mt-4 space-y-3" aria-busy>
              <Skeleton className="h-10 w-24 bg-white/25" />
              <Skeleton className="h-4 w-48 bg-white/25" />
              <Skeleton className="mt-4 h-11 w-40 bg-white/25" />
            </div>
          ) : queue.counts.total === 0 ? (
            <div className="relative mt-4">
              <p className="flex items-center gap-2 text-2xl font-semibold">
                <CheckCircle2 className="size-7" aria-hidden /> {t.dashboard.caughtUp}
              </p>
              <p className="mt-1.5 text-sm">{t.dashboard.caughtUpBody}</p>
              <Button asChild variant="secondary" className="mt-5 border-0 shadow-none">
                <Link href="/notebook/new">
                  <Plus aria-hidden /> {t.dashboard.addWord}
                </Link>
              </Button>
            </div>
          ) : (
            <div className="relative mt-3">
              <p className="text-6xl font-bold tabular-nums tracking-tight">{fmt.num(queue.counts.total)}</p>
              <p className="mt-1 text-sm">
                {t.dashboard.itemsToReview(queue.counts.total)}
                {queue.counts.overdue > 0 && <span className="ms-1 font-semibold">· {t.dashboard.overdue(queue.counts.overdue)}</span>}
                {queue.counts.archive > 0 && <span className="ms-1">· {t.dashboard.fromArchive(queue.counts.archive)}</span>}
              </p>
              <Button asChild size="lg" variant="secondary" className="mt-5 border-0 font-semibold text-accent-soft-foreground shadow-lg">
                <Link href="/review">
                  {t.dashboard.startReview} <ArrowRight className="rtl:rotate-180" aria-hidden />
                </Link>
              </Button>
            </div>
          )}
        </Card>

        {/* Notifications sit beside today's count, so they're the second thing you see (also on phones). */}
        <DashboardInbox className="md:col-span-2" />
        {queue && <TodayReviews queue={queue} className="md:col-span-3" />}
        <Card className={cn('flex flex-col p-6', queue && queue.items.length > 0 ? 'md:col-span-2' : 'md:col-span-5')}>
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <BookOpen className="size-4" aria-hidden /> {t.nav.notebook}
          </div>
          <p className="mt-4 text-[15px]">{t.dashboard.notebookBody}</p>
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            <Button asChild variant="secondary">
              <Link href="/notebook/new">
                <Plus aria-hidden /> {t.common.quickAdd}
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/notebook">{t.dashboard.openNotebook}</Link>
            </Button>
          </div>
        </Card>
        <StreakCard className="md:col-span-5" />
        <MasteryReady className="md:col-span-5" />
      </div>
    </>
  );
}

function VerifyBanner() {
  const { api } = useAuth();
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | { error: string }>('idle');
  async function resend() {
    setState('sending');
    try {
      await api.request('/auth/resend-verification', { method: 'POST', body: {} });
      setState('sent');
    } catch (e) {
      setState({ error: errorMessage(e, t) });
    }
  }
  return (
    <div className="mb-6">
      {state === 'sent' ? (
        <Alert tone="success">{t.dashboard.verificationSent}</Alert>
      ) : (
        <Alert tone={typeof state === 'object' ? 'error' : 'info'}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{typeof state === 'object' ? state.error : t.dashboard.confirmEmail}</span>
            <Button size="sm" variant="secondary" onClick={resend} loading={state === 'sending'}>
              {t.dashboard.resendEmail}
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}
