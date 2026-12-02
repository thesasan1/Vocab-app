'use client';

import { ArrowRight, CheckCircle2, CircleAlert, CircleCheck, CircleX, Eye, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CategoryBadge } from '@/components/entry-badges';
import { MasteryReady } from '@/components/mastery-ready';
import { PageHeader } from '@/components/page-header';
import { ScopeBar } from '@/components/scope-bar';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { AnswerKeys, OUTCOMES, nextReviewText, percent, type AttemptResult, type Outcome, type ReviewCard, type ReviewSession, type TodayQueue } from '@/lib/review';
import { notifyDueChanged } from '@/lib/use-due';
import { isWhole, scopeFromParams, scopeToApiQuery, scopeToBody, type UrlScope } from '@/lib/scope';
import { cn } from '@/lib/utils';
import { CATEGORY_FIELDS, localToday } from '@/lib/vocabulary';

type View =
  | { name: 'loading' }
  | { name: 'error'; message: string }
  | { name: 'intro'; queue: TodayQueue }
  | { name: 'session'; session: ReviewSession }
  | { name: 'paused'; session: ReviewSession }
  | { name: 'done'; session: ReviewSession | null };

export default function ReviewPage() {
  return (
    <Suspense>
      <Review />
    </Suspense>
  );
}

function Review() {
  const { api } = useAuth();
  const { t } = useI18n();
  const params = useSearchParams();
  const qs = params.toString();
  // A scope from a collection page or a focus filter (D-050); empty is the whole daily queue.
  const scope = useMemo(() => scopeFromParams(new URLSearchParams(qs)), [qs]);
  const [view, setView] = useState<View>({ name: 'loading' });
  const [busy, setBusy] = useState(false);

  const loadIntro = useCallback(() => {
    setView({ name: 'loading' });
    const q = scopeToApiQuery(scope);
    api.request<TodayQueue>(`/reviews/today${q ? `?${q}` : ''}`).then(
      (queue) => setView(queue.counts.total === 0 ? { name: 'done', session: null } : { name: 'intro', queue }),
      (e: unknown) => setView({ name: 'error', message: errorMessage(e, t) }),
    );
  }, [api, t, scope]);
  useEffect(loadIntro, [loadIntro]);

  const show = useCallback((s: ReviewSession) => {
    if (s.status === 'completed' || s.remaining.length === 0) setView({ name: 'done', session: s });
    else if (s.status === 'paused') setView({ name: 'paused', session: s });
    else setView({ name: 'session', session: s });
  }, []);

  // Starts today's session or resumes the open one (the server decides).
  const start = useCallback(async () => {
    setBusy(true);
    try {
      const body = scopeToBody(scope);
      const s = await api.request<ReviewSession>('/reviews/sessions', { method: 'POST', body: body ? { scope: body } : {} });
      show(s);
    } catch (e) {
      setView({ name: 'error', message: errorMessage(e, t) });
    } finally {
      setBusy(false);
    }
  }, [api, show, t, scope]);

  const pause = useCallback(
    async (s: ReviewSession) => {
      setBusy(true);
      try {
        show(await api.request<ReviewSession>(`/reviews/sessions/${s.id}/pause`, { method: 'POST', body: {} }));
      } catch (e) {
        setView({ name: 'error', message: errorMessage(e, t) });
      } finally {
        setBusy(false);
      }
    },
    [api, show, t],
  );

  return (
    <div className="mx-auto max-w-2xl">
      {view.name === 'loading' && (
        <div className="space-y-4" aria-busy aria-label={t.review.loading}>
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {view.name === 'error' && (
        <>
          <PageHeader title={t.review.title} />
          <div className="space-y-3">
            <Alert tone="error">{view.message}</Alert>
            <Button variant="secondary" onClick={loadIntro}>
              <RotateCcw aria-hidden /> {t.common.tryAgain}
            </Button>
          </div>
        </>
      )}
      {view.name === 'intro' && <Intro queue={view.queue} onStart={start} busy={busy} scope={scope} />}
      {view.name === 'paused' && <Paused session={view.session} onResume={start} busy={busy} />}
      {view.name === 'session' && <Session key={view.session.id} initial={view.session} onUpdate={show} onPause={pause} pausing={busy} />}
      {view.name === 'done' && <Done session={view.session} scope={scope} />}
    </div>
  );
}

/* ───────────────────────── Intro: today's queue (§12.4) ───────────────────────── */

function Intro({ queue, onStart, busy, scope }: { queue: TodayQueue; onStart: () => void; busy: boolean; scope: UrlScope }) {
  const { t, fmt } = useI18n();
  const c = queue.counts;
  const minutes = Math.max(1, Math.round((c.total * 25) / 60));
  return (
    <>
      <PageHeader title={t.review.title} description={t.review.subtitle} />
      <ScopeBar scope={scope} path="/review" focus />
      <Card className="p-6 sm:p-8">
        <p className="text-5xl font-semibold tabular-nums tracking-tight">{fmt.num(c.total)}</p>
        <p className="mt-1 text-muted-foreground">
          {t.review.itemsDue(c.total, minutes)}
        </p>
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label={t.review.active} value={fmt.num(c.active)} />
          <Stat label={t.review.archive} value={fmt.num(c.archive)} />
          <Stat label={t.review.overdue} value={fmt.num(c.overdue)} tone={c.overdue > 0 ? 'warning' : undefined} />
          <Stat label={t.review.recovery} value={fmt.num(c.recovery)} />
        </dl>
        <Button size="lg" className="mt-8 w-full sm:w-auto" onClick={onStart} loading={busy} autoFocus>
          {t.review.start} <ArrowRight className="rtl:rotate-180" aria-hidden />
        </Button>
        {c.overdue > 0 && <p className="mt-3 text-sm text-muted-foreground">{t.review.overdueFirst}</p>}
      </Card>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'warning' }) {
  return (
    <div className="rounded-xl bg-surface-2 px-4 py-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={cn('mt-0.5 text-xl font-semibold tabular-nums', tone === 'warning' && 'text-warning')}>{value}</dd>
    </div>
  );
}

/* ───────────────────────── Session ───────────────────────── */

function Session({ initial, onUpdate, onPause, pausing }: { initial: ReviewSession; onUpdate: (s: ReviewSession) => void; onPause: (s: ReviewSession) => void; pausing: boolean }) {
  const { api } = useAuth();
  const { t, fmt, dir } = useI18n();
  const [session, setSession] = useState(initial);
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const keys = useRef(new AnswerKeys());
  const today = useMemo(localToday, []);
  const card = session.remaining[0];
  const revealRef = useRef<HTMLButtonElement>(null);
  const promptRef = useRef<HTMLHeadingElement>(null);

  // Move focus to each new card so keyboard and screen-reader users follow along.
  useEffect(() => {
    setRevealed(false);
    promptRef.current?.focus();
  }, [card?.entryId]);

  const refresh = useCallback(async () => {
    const s = await api.request<ReviewSession>(`/reviews/sessions/${session.id}`);
    setSession(s);
    if (s.status === 'completed' || s.remaining.length === 0) onUpdate(s);
  }, [api, session.id, onUpdate]);

  const answer = useCallback(
    async (outcome: Outcome) => {
      if (!card || submitting) return;
      setSubmitting(outcome);
      setError(null);
      try {
        const result = await api.request<AttemptResult>(`/reviews/${card.entryId}/attempt`, {
          method: 'POST',
          body: { outcome, sessionId: session.id },
          headers: { 'Idempotency-Key': keys.current.for(session.id, card.entryId) },
        });
        keys.current.done(session.id, card.entryId);
        setFeedback(nextReviewText(result, today, t));
        notifyDueChanged();
        await refresh();
      } catch (e) {
        if (e instanceof ApiError && ['NO_PENDING_REVIEW', 'REVIEW_NOT_DUE', 'ENTRY_NOT_FOUND'].includes(e.code)) {
          // Already answered elsewhere, or no longer due: move on without losing anything.
          keys.current.done(session.id, card.entryId);
          await refresh().catch(() => undefined);
        } else if (e instanceof ApiError && e.code === 'SESSION_COMPLETED') {
          await refresh().catch(() => undefined);
        } else {
          setError(`${errorMessage(e, t)} ${t.review.answerNotLost}`);
        }
      } finally {
        setSubmitting(null);
      }
    },
    [api, card, session.id, submitting, refresh, today, t],
  );

  // Keyboard: Space/Enter reveals; 1/2/3 rate once revealed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter') && !t.closest('button, a')) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed) {
        const o = OUTCOMES.find((x) => x.key === e.key);
        if (o) {
          e.preventDefault();
          void answer(o.value);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed, answer]);

  if (!card) return null;
  const pct = percent(session.progress.answered, session.progress.total);

  return (
    <div>
      <div className="mb-5 flex items-center gap-3">
        <div className="flex-1">
          <div className="mb-1.5 flex justify-between text-xs font-medium text-muted-foreground">
            <span>
              {t.review.done(session.progress.answered, session.progress.total)}
            </span>
            <span>{fmt.num(pct)}%</span>
          </div>
          <div role="progressbar" aria-label={t.review.progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="ms-0 h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onPause(session)} loading={pausing}>
          <Pause aria-hidden /> {t.review.pause}
        </Button>
      </div>

      <div aria-live="polite" className="sr-only">
        {feedback}
      </div>
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      <Card key={card.entryId} className="animate-enter overflow-hidden">
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={card.category} />
            <Badge tone={card.bucket === 'recovery' || card.bucket.endsWith('overdue') ? 'warning' : card.cycleKind === 'archive' ? 'success' : 'accent'}>{t.review.buckets[card.bucket]}</Badge>
            {card.daysOverdue > 0 && <span className="text-xs text-muted-foreground">{t.review.daysLate(card.daysOverdue)}</span>}
          </div>
          <h1 ref={promptRef} tabIndex={-1} dir="ltr" lang="en" className={cn('mt-6 break-words text-3xl font-semibold tracking-tight outline-none sm:text-4xl', dir === 'rtl' ? 'text-right' : 'text-left')}>
            {card.term}
          </h1>
          <p className="mt-3 text-muted-foreground">{t.review.prompts[card.category]}</p>
        </div>

        {revealed ? (
          <div className="animate-enter border-t bg-surface-2/40 p-6 sm:p-8">
            <Answer card={card} />
          </div>
        ) : (
          <div className="border-t p-4 sm:p-6">
            <Button ref={revealRef} size="lg" variant="secondary" className="w-full" onClick={() => setRevealed(true)}>
              <Eye aria-hidden /> {t.review.showAnswer}
              <kbd dir="ltr" className="ms-2 hidden rounded border bg-surface-2 px-1.5 text-xs text-muted-foreground sm:inline">Space</kbd>
            </Button>
          </div>
        )}
      </Card>

      {revealed && (
        <div className="mt-4 animate-enter">
          <p className="mb-2 text-center text-sm text-muted-foreground">{t.review.howDidItGo}</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t.review.rate}>
            {OUTCOMES.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  haptic(o.value);
                  void answer(o.value);
                }}
                disabled={submitting !== null}
                aria-keyshortcuts={o.key}
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-2xl border px-2 py-3.5 text-sm font-semibold transition-[transform,background-color] active:scale-[0.97] disabled:opacity-60',
                  o.value === 'forgotten' && 'border-danger/30 bg-danger-soft text-danger hover:brightness-105',
                  o.value === 'difficult' && 'border-warning/30 bg-warning-soft text-warning hover:brightness-105',
                  o.value === 'remembered' && 'border-success/30 bg-success-soft text-success hover:brightness-105',
                  submitting === o.value && 'animate-pulse',
                )}
              >
                <OutcomeIcon outcome={o.value} />
                {t.outcomes[o.value]}
                <span className="text-[11px] font-normal text-foreground/60">
                  <span className="hidden sm:inline">{fmt.num(Number(o.key))} · </span>
                  {t.outcomes[`${o.value}Hint`]}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {feedback && !error && <p className="mt-4 text-center text-xs text-muted-foreground">{feedback}</p>}
    </div>
  );
}

function Answer({ card }: { card: ReviewCard }) {
  const { t, dir } = useI18n();
  const fields = CATEGORY_FIELDS[card.category].filter((f) => {
    const v = card.answer[f.name];
    return Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== '';
  });
  if (fields.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        {t.review.noDetails}{' '}
        <Link href={`/notebook/${card.entryId}/edit`} className="font-medium text-accent hover:underline">
          {t.review.addMeaning}
        </Link>{' '}
        {t.review.addMeaningTail}
      </p>
    );
  return (
    <dl className="space-y-4">
      {fields.slice(0, 6).map((f) => {
        const v = card.answer[f.name];
        return (
          <div key={f.name}>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t.fields[f.name]}</dt>
            <dd className="mt-1 text-[15px] leading-relaxed">
              {Array.isArray(v) ? (
                <ul className="space-y-0.5">
                  {v.map((x, i) => (
                    <li key={i} dir="auto" className="text-start">
                      {String(x)}
                    </li>
                  ))}
                </ul>
              ) : f.options ? (
                (t.options[String(v)] ?? String(v))
              ) : (
                <p dir={f.fa ? 'rtl' : 'ltr'} lang={f.fa ? 'fa' : 'en'} className={cn('whitespace-pre-line', f.fa && 'text-lg', dir === 'rtl' || f.fa ? 'text-right' : 'text-left')}>
                  {String(v)}
                </p>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/* ───────────────────────── Paused & done ───────────────────────── */

function Paused({ session, onResume, busy }: { session: ReviewSession; onResume: () => void; busy: boolean }) {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t.review.pausedTitle} description={t.review.pausedSubtitle} />
      <Card className="p-6 sm:p-8">
        <p className="text-lg font-semibold">
          {t.review.done(session.progress.answered, session.progress.total)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{t.review.leftInSession(session.progress.remaining)}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button size="lg" onClick={onResume} loading={busy} autoFocus>
            <Play className="rtl:rotate-180" aria-hidden /> {t.review.resume}
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link href="/dashboard">{t.common.backToDashboard}</Link>
          </Button>
        </div>
      </Card>
    </>
  );
}

function Done({ session, scope }: { session: ReviewSession | null; scope: UrlScope }) {
  const { t, fmt } = useI18n();
  const s = session?.summary;
  const scoped = !isWhole(scope);
  return (
    <>
      <PageHeader title={t.review.title} />
      <ScopeBar scope={scope} path="/review" focus />
      <Card className="flex flex-col items-center px-6 py-12 text-center">
        <span className="grid size-16 animate-pop place-items-center rounded-3xl bg-success-soft text-success ring-8 ring-success-soft/40">
          <CheckCircle2 className="size-8" aria-hidden />
        </span>
        <h2 className="mt-4 text-xl font-semibold">{s && s.attempts > 0 ? t.review.sessionComplete : t.review.caughtUp}</h2>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {s && s.attempts > 0 ? t.review.sessionCompleteBody : scoped ? t.scope.nothingHere : t.review.caughtUpBody}
        </p>
        {s && s.attempts > 0 && (
          <dl className="mt-6 grid w-full max-w-sm grid-cols-3 gap-2">
            <SummaryStat label={t.outcomes.remembered} value={fmt.num(s.remembered)} className="text-success" />
            <SummaryStat label={t.outcomes.difficult} value={fmt.num(s.difficult)} className="text-warning" />
            <SummaryStat label={t.outcomes.forgotten} value={fmt.num(s.forgotten)} className="text-danger" />
          </dl>
        )}
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/dashboard">{t.common.backToDashboard}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/notebook/new">
              <Plus aria-hidden /> {t.review.addWords}
            </Link>
          </Button>
        </div>
      </Card>
      <MasteryReady afterReview className="mt-4" />
    </>
  );
}

function SummaryStat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex flex-col-reverse rounded-xl bg-surface-2 px-3 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('text-2xl font-semibold tabular-nums', className)}>{value}</dd>
    </div>
  );
}

function OutcomeIcon({ outcome }: { outcome: Outcome }) {
  const Icon = outcome === 'remembered' ? CircleCheck : outcome === 'difficult' ? CircleAlert : CircleX;
  return <Icon className="mb-0.5 size-5" aria-hidden />;
}

/** A short vibration on phones that support it (Android); a no-op elsewhere. */
function haptic(outcome: Outcome) {
  try {
    navigator.vibrate?.(outcome === 'remembered' ? 12 : outcome === 'difficult' ? [10, 50, 10] : 30);
  } catch {
    // Some browsers throw when vibration isn't allowed; feedback is optional.
  }
}
