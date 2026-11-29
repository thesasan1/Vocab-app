'use client';

import { ArrowRight, BookOpen, CheckCircle2, Plus, Repeat2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { MasteryReady } from '@/components/mastery-ready';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface TodayQueue {
  today: string;
  counts: { total: number; overdue: number; active: number; archive: number; recovery: number };
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function DashboardPage() {
  const { api, user } = useAuth();
  const [queue, setQueue] = useState<TodayQueue | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.request<TodayQueue>('/reviews/today').then(setQueue, (e: unknown) => setError(errorMessage(e)));
  }, [api]);
  useEffect(load, [load]);

  const first = user?.name?.split(' ')[0];
  return (
    <>
      <PageHeader title={`${greeting()}${first ? `, ${first}` : ''}`} description="Here’s your learning for today." />
      {user && !user.emailVerified && <VerifyBanner />}

      <div className="grid gap-4 md:grid-cols-5">
        <Card className="p-6 md:col-span-3">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Repeat2 className="size-4" aria-hidden /> Daily Review
          </div>
          {error ? (
            <div className="mt-4 space-y-3">
              <Alert tone="error">{error}</Alert>
              <Button variant="secondary" onClick={load}>
                Try again
              </Button>
            </div>
          ) : !queue ? (
            <div className="mt-4 space-y-3" aria-busy>
              <Skeleton className="h-10 w-24" />
              <Skeleton className="h-4 w-48" />
              <Skeleton className="mt-4 h-11 w-40" />
            </div>
          ) : queue.counts.total === 0 ? (
            <div className="mt-4">
              <p className="flex items-center gap-2 text-2xl font-semibold">
                <CheckCircle2 className="size-6 text-success" aria-hidden /> All caught up
              </p>
              <p className="mt-1.5 text-sm text-muted-foreground">No reviews are due today. Add new words to keep growing.</p>
              <Button asChild variant="secondary" className="mt-5">
                <Link href="/notebook/new">
                  <Plus aria-hidden /> Add a word
                </Link>
              </Button>
            </div>
          ) : (
            <div className="mt-4">
              <p className="text-4xl font-semibold tabular-nums tracking-tight">{queue.counts.total}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {queue.counts.total === 1 ? 'item' : 'items'} to review
                {queue.counts.overdue > 0 && <span className="ms-1 font-medium text-warning">· {queue.counts.overdue} overdue</span>}
                {queue.counts.archive > 0 && <span className="ms-1">· {queue.counts.archive} from your Archive</span>}
              </p>
              <Button asChild size="lg" className="mt-5">
                <Link href="/review">
                  Start review <ArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
          )}
        </Card>

        <Card className="flex flex-col p-6 md:col-span-2">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <BookOpen className="size-4" aria-hidden /> My Notebook
          </div>
          <p className="mt-4 text-[15px]">Save expressions, phrasal verbs and common mistakes. Each new entry starts its learning cycle automatically.</p>
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            <Button asChild variant="secondary">
              <Link href="/notebook/new">
                <Plus aria-hidden /> Quick Add
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/notebook">Open notebook</Link>
            </Button>
          </div>
        </Card>
        <MasteryReady className="md:col-span-5" />
      </div>
    </>
  );
}

function VerifyBanner() {
  const { api } = useAuth();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | { error: string }>('idle');
  async function resend() {
    setState('sending');
    try {
      await api.request('/auth/resend-verification', { method: 'POST', body: {} });
      setState('sent');
    } catch (e) {
      setState({ error: errorMessage(e) });
    }
  }
  return (
    <div className="mb-6">
      {state === 'sent' ? (
        <Alert tone="success">Verification email sent. Check your inbox.</Alert>
      ) : (
        <Alert tone={typeof state === 'object' ? 'error' : 'info'}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{typeof state === 'object' ? state.error : 'Confirm your email address to keep your account secure.'}</span>
            <Button size="sm" variant="secondary" onClick={resend} loading={state === 'sending'}>
              Resend email
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}
