'use client';

import { ArrowLeft, CalendarClock, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { CategoryBadge, StatusBadge } from '@/components/entry-badges';
import { MasteryPanel } from '@/components/mastery-panel';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { CATEGORY_FIELDS, categoryName, dueLabel, eventLabel, localToday, type Entry, type EntryHistory } from '@/lib/vocabulary';

function EntryDetail() {
  const { id } = useParams<{ id: string }>();
  const created = useSearchParams().get('created') === '1';
  const { api } = useAuth();
  const router = useRouter();
  const [entry, setEntry] = useState<Entry | null>(null);
  const [history, setHistory] = useState<EntryHistory | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [archived, setArchived] = useState(false);
  const today = useMemo(localToday, []);

  const load = useCallback(() => {
    setError(null);
    Promise.all([api.request<Entry>(`/vocabulary/${id}`), api.request<EntryHistory>(`/vocabulary/${id}/history`)]).then(
      ([e, h]) => {
        setEntry(e);
        setHistory(h);
      },
      (e: unknown) => setError({ message: errorMessage(e), notFound: e instanceof ApiError && (e.code === 'ENTRY_NOT_FOUND' || e.status === 404 || e.code === 'VALIDATION_ERROR') }),
    );
  }, [api, id]);
  useEffect(load, [load]);

  async function remove() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.request(`/vocabulary/${id}`, { method: 'DELETE' });
      router.replace('/notebook');
    } catch (e) {
      setDeleteError(errorMessage(e));
      setDeleting(false);
      setConfirming(false);
    }
  }

  if (error)
    return (
      <div className="space-y-4">
        <BackLink />
        {error.notFound ? (
          <Card className="px-6 py-14 text-center">
            <h1 className="text-lg font-semibold">Entry not found</h1>
            <p className="mt-1 text-sm text-muted-foreground">It may have been deleted.</p>
            <Button asChild variant="secondary" className="mt-6">
              <Link href="/notebook">Back to notebook</Link>
            </Button>
          </Card>
        ) : (
          <>
            <Alert tone="error">{error.message}</Alert>
            <Button variant="secondary" onClick={load}>
              Try again
            </Button>
          </>
        )}
      </div>
    );

  if (!entry)
    return (
      <div className="space-y-4" aria-busy>
        <BackLink />
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-48 w-full" />
      </div>
    );

  const fields = CATEGORY_FIELDS[entry.category].filter((f) => {
    const v = entry.data[f.name];
    return Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== '';
  });
  const r = entry.nextReview;

  return (
    <div className="space-y-6">
      <BackLink />
      {created && <Alert tone="success">Saved to your notebook. Its first review is scheduled.</Alert>}
      {deleteError && <Alert tone="error">{deleteError}</Alert>}
      {archived && entry.nextReview && (
        <Alert tone="success">
          Mastery confirmed. It’s in your Archive now. First check-in: {dueLabel(entry.nextReview, today).replace(/^Due /, '')}.
        </Alert>
      )}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 dir="auto" className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">
            {entry.term}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={entry.category} />
            <StatusBadge status={entry.status} />
            {entry.masteryEligible && <Badge tone="success">Ready for mastery check</Badge>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="secondary">
            <Link href={`/notebook/${entry.id}/edit`}>
              <Pencil aria-hidden /> Edit
            </Link>
          </Button>
          <Button variant="ghost" size="icon" aria-label="Delete entry" onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      </header>

      {entry.status === 'mastered' && (
        <MasteryPanel
          entry={entry}
          onConfirmed={(e) => {
            setEntry(e);
            setArchived(true);
            api.request<EntryHistory>(`/vocabulary/${id}/history`).then(setHistory, () => undefined);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 sm:p-6 lg:col-span-2">
          <h2 className="sr-only">Details</h2>
          {fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No details yet.{' '}
              <Link href={`/notebook/${entry.id}/edit`} className="font-medium text-accent hover:underline">
                Add a meaning or an example
              </Link>{' '}
              to make reviews easier.
            </p>
          ) : (
            <dl className="space-y-5">
              {fields.map((f) => {
                const v = entry.data[f.name];
                return (
                  <div key={f.name}>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{f.label}</dt>
                    <dd className="mt-1 text-[15px] leading-relaxed">
                      {Array.isArray(v) ? (
                        <ul className="space-y-1">
                          {v.map((x, i) => (
                            <li key={i} dir="auto">
                              {String(x)}
                            </li>
                          ))}
                        </ul>
                      ) : f.options ? (
                        f.options.find((o) => o.value === v)?.label ?? String(v)
                      ) : (
                        <p dir={f.fa ? 'rtl' : 'auto'} lang={f.fa ? 'fa' : undefined} className="whitespace-pre-line text-start">
                          {String(v)}
                        </p>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
          {entry.tags.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-1.5 border-t pt-4">
              {entry.tags.map((t) => (
                <Link key={t} href={`/notebook?tag=${encodeURIComponent(t)}`} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                  #{t}
                </Link>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <CalendarClock className="size-4" aria-hidden /> Next review
            </h2>
            {r ? (
              <>
                <p className={cn('mt-2 text-lg font-semibold', r.isOverdue && 'text-warning')}>{dueLabel(r, today)}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {r.cycleKind === 'archive' ? 'Archive check' : `Stage ${r.stage} of 5`}
                  {r.kind === 'reinforcement' && ' · extra practice'}
                  {r.isRecovery && ' · recovery'}
                </p>
                {r.isDue && (
                  <Button asChild size="sm" className="mt-4">
                    <Link href="/review">Review now</Link>
                  </Button>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">{entry.masteryEligible ? 'Cycle complete. Confirm mastery to move it to your Archive.' : 'Nothing scheduled.'}</p>
            )}
          </Card>
          <Card className="p-5 text-sm">
            <p className="text-muted-foreground">{categoryName(entry.category)}</p>
            <p className="mt-1 text-muted-foreground">Added {new Date(entry.createdAt).toLocaleDateString('en', { dateStyle: 'medium' })}</p>
          </Card>
        </div>
      </div>

      <section aria-labelledby="timeline-title">
        <h2 id="timeline-title" className="mb-3 text-lg font-semibold">
          Learning timeline
        </h2>
        <Card className="p-5 sm:p-6">
          {!history || history.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity yet.</p>
          ) : (
            <ol className="relative space-y-4 border-s ps-5">
              {[...history.events].reverse().map((ev) => (
                <li key={ev.id} className="relative">
                  <span aria-hidden className={cn('absolute -start-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-surface', dotColor(ev.type, ev.data))} />
                  <p className="text-sm font-medium">{eventLabel(ev.type, ev.data)}</p>
                  <p className="text-xs text-muted-foreground">
                    <time dateTime={ev.occurredAt}>{new Date(ev.occurredAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </section>

      <ConfirmDialog open={confirming} title="Delete this entry?" confirmLabel="Delete" danger busy={deleting} onConfirm={remove} onCancel={() => setConfirming(false)}>
        “<bdi>{entry.term}</bdi>” and its review schedule will be removed from your notebook.
      </ConfirmDialog>
    </div>
  );
}

function dotColor(type: string, data: unknown): string {
  const outcome = data && typeof data === 'object' && 'outcome' in data ? String((data as { outcome: unknown }).outcome).toLowerCase() : '';
  if (outcome === 'forgotten' || type === 'cycle_closed_forgotten') return 'bg-danger';
  if (outcome === 'difficult' || type === 'reinforcement_scheduled') return 'bg-warning';
  if (type.startsWith('mastery') || type === 'archived' || type === 'cycle_completed' || outcome === 'remembered') return 'bg-success';
  return 'bg-accent';
}

function BackLink() {
  return (
    <Link href="/notebook" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /> Notebook
    </Link>
  );
}

export default function EntryPage() {
  return (
    <Suspense>
      <EntryDetail />
    </Suspense>
  );
}
