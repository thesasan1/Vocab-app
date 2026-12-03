'use client';

import { ArrowLeft, CalendarClock, Pencil, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { CategoryBadge, StatusBadge } from '@/components/entry-badges';
import { EntryCollectionsCard, OccurrencesSection } from '@/components/collections/entry-collections';
import { PossibleDuplicates } from '@/components/possible-duplicates';
import { MasteryPanel } from '@/components/mastery-panel';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { CATEGORY_FIELDS, dueLabel, editedFields, eventLabel, fieldLabel, localToday, valueText, whenLabel, type Entry, type EntryHistory } from '@/lib/vocabulary';

function EntryDetail() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const created = params.get('created') === '1';
  const contextAdded = params.get('context') === 'added';
  const { api } = useAuth();
  const { t, fmt, dir } = useI18n();
  const router = useRouter();
  const [entry, setEntry] = useState<Entry | null>(null);
  const [history, setHistory] = useState<EntryHistory | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [archived, setArchived] = useState(false);
  const [mergedNote, setMergedNote] = useState<string | null>(null);
  const [mergeCount, setMergeCount] = useState(0);
  const today = useMemo(localToday, []);

  const load = useCallback(() => {
    setError(null);
    Promise.all([api.request<Entry>(`/vocabulary/${id}`), api.request<EntryHistory>(`/vocabulary/${id}/history`)]).then(
      ([e, h]) => {
        setEntry(e);
        setHistory(h);
      },
      (e: unknown) => setError({ message: errorMessage(e, t), notFound: e instanceof ApiError && (e.code === 'ENTRY_NOT_FOUND' || e.status === 404 || e.code === 'VALIDATION_ERROR') }),
    );
  }, [api, id, t]);
  useEffect(load, [load]);

  async function remove() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.request(`/vocabulary/${id}`, { method: 'DELETE' });
      router.replace('/notebook');
    } catch (e) {
      setDeleteError(errorMessage(e, t));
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
            <h1 className="text-lg font-semibold">{t.entry.notFoundTitle}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t.entry.notFoundBody}</p>
            <Button asChild variant="secondary" className="mt-6">
              <Link href="/notebook">{t.entry.backToNotebook}</Link>
            </Button>
          </Card>
        ) : (
          <>
            <Alert tone="error">{error.message}</Alert>
            <Button variant="secondary" onClick={load}>
              {t.common.tryAgain}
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
      {created && <Alert tone="success">{t.entry.savedCreated}</Alert>}
      {contextAdded && <Alert tone="success">{t.dupes.exampleAdded}</Alert>}
      {deleteError && <Alert tone="error">{deleteError}</Alert>}
      {archived && entry.nextReview && (
        <Alert tone="success">
          {t.entry.archivedNotice(whenLabel(entry.nextReview.dueOn, today, t, fmt))}
        </Alert>
      )}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 dir="ltr" className={cn('break-words text-2xl font-semibold tracking-tight sm:text-3xl', dir === 'rtl' ? 'text-right' : 'text-left')}>
            {entry.term}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={entry.category} />
            <StatusBadge status={entry.status} />
            {entry.masteryEligible && <Badge tone="success">{t.entry.readyBadge}</Badge>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="secondary">
            <Link href={`/notebook/${entry.id}/edit`}>
              <Pencil aria-hidden /> {t.common.edit}
            </Link>
          </Button>
          <Button variant="ghost" size="icon" aria-label={t.entry.deleteEntry} onClick={() => setConfirming(true)}>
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
          <h2 className="sr-only">{t.entry.details}</h2>
          {fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t.entry.noDetails}{' '}
              <Link href={`/notebook/${entry.id}/edit`} className="font-medium text-accent hover:underline">
                {t.entry.addDetailsLink}
              </Link>{' '}
              {t.entry.addDetailsTail}
            </p>
          ) : (
            <dl className="space-y-5">
              {fields.map((f) => {
                const v = entry.data[f.name];
                return (
                  <div key={f.name}>
                    <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {t.fields[f.name]}
                      <SourceBadge source={entry.fieldSources?.[f.name]} />
                    </dt>
                    <dd className="mt-1 text-[15px] leading-relaxed">
                      {Array.isArray(v) ? (
                        <ul className="space-y-1">
                          {v.map((x, i) => (
                            <li key={i} dir="auto" className="text-start">
                              {String(x)}
                            </li>
                          ))}
                        </ul>
                      ) : f.options ? (
                        (t.options[String(v)] ?? String(v))
                      ) : (
                        <p dir={f.fa ? 'rtl' : 'ltr'} lang={f.fa ? 'fa' : 'en'} className={cn('whitespace-pre-line', dir === 'rtl' ? 'text-right' : f.fa ? 'text-right' : 'text-left')}>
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
              <CalendarClock className="size-4" aria-hidden /> {t.entry.nextReview}
            </h2>
            {r ? (
              <>
                <p className={cn('mt-2 text-lg font-semibold', r.isOverdue && 'text-warning')}>{dueLabel(r, today, t, fmt)}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {r.cycleKind === 'archive' ? t.entry.archiveCheck : t.entry.stageOf(r.stage)}
                  {r.kind === 'reinforcement' && t.entry.extraPractice}
                  {r.isRecovery && t.entry.recovery}
                </p>
                {r.isDue && (
                  <Button asChild size="sm" className="mt-4">
                    <Link href="/review">{t.entry.reviewNow}</Link>
                  </Button>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">{entry.masteryEligible ? t.entry.cycleCompleteHint : t.entry.nothingScheduled}</p>
            )}
          </Card>
          <EntryCollectionsCard entryId={entry.id} initial={entry.collections ?? []} />
          <Card className="p-5 text-sm">
            <p className="text-muted-foreground">{t.categories[entry.category].name}</p>
            <p className="mt-1 text-muted-foreground">{t.entry.added(fmt.date(entry.createdAt))}</p>
          </Card>
        </div>
      </div>

      {mergedNote && <Alert tone="success">{mergedNote}</Alert>}
      <PossibleDuplicates
        entry={entry}
        onMerged={(term) => {
          setMergedNote(t.dupes.mergedFrom(term));
          setMergeCount((n) => n + 1);
          load();
        }}
      />

      <OccurrencesSection key={`occ-${mergeCount}`} entryId={entry.id} />

      <section aria-labelledby="timeline-title">
        <h2 id="timeline-title" className="mb-3 text-lg font-semibold">
          {t.entry.timeline}
        </h2>
        <Card className="p-5 sm:p-6">
          {!history || history.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.entry.noActivity}</p>
          ) : (
            <ol className="relative space-y-4 border-s ps-5">
              {[...history.events].reverse().map((ev) => (
                <li key={ev.id} className="relative">
                  <span aria-hidden className={cn('absolute -start-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-surface', dotColor(ev.type, ev.data))} />
                  <p className="text-sm font-medium">{eventLabel(ev.type, ev.data, t)}</p>
                  {ev.type === 'entry_edited' && editedFields(ev.data).length > 0 && (
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{t.provenance.showChanges}</summary>
                      <dl className="mt-2 space-y-2">
                        {editedFields(ev.data).map((c) => (
                          <div key={c.field}>
                            <dt className="font-medium">{fieldLabel(c.field, t)}</dt>
                            <dd className="text-muted-foreground">
                              <del dir="auto">{valueText(c.from) || t.provenance.empty}</del> → <ins dir="auto" className="text-foreground no-underline">{valueText(c.to) || t.provenance.empty}</ins>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  )}
                  <p className="text-xs text-muted-foreground">
                    <time dateTime={ev.occurredAt}>{fmt.dateTime(ev.occurredAt)}</time>
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </section>

      <ConfirmDialog open={confirming} title={t.entry.deleteTitle} confirmLabel={t.common.delete} cancelLabel={t.common.cancel} danger busy={deleting} onConfirm={remove} onCancel={() => setConfirming(false)}>
        {t.entry.deleteBody(entry.term)}
      </ConfirmDialog>
    </div>
  );
}

/** Shows where a field came from (D-053): nothing for the learner's own words. */
function SourceBadge({ source }: { source?: 'user' | 'ai' | 'ai_edited' }) {
  const t = useT();
  if (source !== 'ai' && source !== 'ai_edited') return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-foreground" title={source === 'ai' ? t.provenance.aiLabel : t.provenance.aiEditedLabel}>
      <Sparkles className="size-3" aria-hidden />
      <span aria-hidden>{source === 'ai' ? t.provenance.ai : t.provenance.aiEdited}</span>
      <span className="sr-only">{source === 'ai' ? t.provenance.aiLabel : t.provenance.aiEditedLabel}</span>
    </span>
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
  const { t } = useI18n();
  return (
    <Link href="/notebook" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /> {t.entry.back}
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
