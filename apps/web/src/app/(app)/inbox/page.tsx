'use client';

import { CATEGORY_SLUGS, CAPTURE_TEXT_MAX, IMPORT_ACCEPT, type CategorySlug } from '@vocab/shared';
import { Check, CheckCheck, ExternalLink, FileUp, FolderTree, Square, Inbox as InboxIcon, Pencil, RotateCcw, Sparkles, Wand2, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CollectionSuggestionCard } from '@/components/collection-suggestion';
import { CategoryBadge } from '@/components/entry-badges';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { buildTree, flattenTree, type Collection } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';
import { meaningField, readyToApprove, type AutomationLevel, type CaptureDto, type InboxItemDto } from '@/lib/inbox';
import { cn } from '@/lib/utils';
import { useAiEnabled } from '@/lib/use-ai-status';

/** The Learning Inbox (D-051): capture text, then approve, edit or reject what was found. */
type Tab = 'pending' | 'approved' | 'rejected';

export default function InboxPage() {
  const { api } = useAuth();
  const { t } = useI18n();
  const l = t.learn;
  const [tab, setTab] = useState<Tab>('pending');
  const [items, setItems] = useState<InboxItemDto[] | null>(null);
  const [level, setLevel] = useState<AutomationLevel>('assisted');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const loadCollections = useCallback(() => {
    api.request<Collection[]>('/collections').then(setCollections, () => undefined);
  }, [api]);
  useEffect(loadCollections, [loadCollections]);
  const trails = new Map(flattenTree(buildTree(collections)).map(({ node, trail }) => [node.id, trail.join(' › ')]));

  const load = useCallback(() => {
    api.request<{ items: InboxItemDto[]; automation: { level: AutomationLevel } }>(`/inbox?status=${tab}&limit=100`).then(
      (r) => {
        setItems(r.items);
        setLevel(r.automation.level);
      },
      (e: unknown) => setError(errorMessage(e, t)),
    );
  }, [api, t, tab]);
  useEffect(load, [load]);

  const smart = tab === 'pending' && level === 'smart';
  const ready = items && tab === 'pending' ? readyToApprove(items, smart) : [];

  async function approveAll() {
    setBusyAll(true);
    setError(null);
    try {
      const r = await api.request<{ approved: number; results: { ok: boolean }[] }>('/inbox/approve', { method: 'POST', body: { ids: ready } });
      const failed = r.results.length - r.approved;
      setNotice([l.approvedN(r.approved), failed ? l.skippedN(failed) : ''].filter(Boolean).join(' '));
      load();
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusyAll(false);
    }
  }

  const done = useCallback((id: string, message: string) => {
    setNotice(message);
    setItems((list) => list?.filter((i) => i.id !== id) ?? null);
  }, []);
  const replace = useCallback((item: InboxItemDto, message?: string) => {
    if (message) setNotice(message);
    setItems((list) => list?.map((i) => (i.id === item.id ? item : i)) ?? null);
  }, []);

  const groups: [string | null, InboxItemDto[]][] = !items ? [] : smart ? [[l.readyGroup, items.filter((i) => i.confident)], [l.reviewGroup, items.filter((i) => !i.confident)]] : [[null, items]];
  const emptyText = tab === 'approved' ? l.savedEmpty : tab === 'rejected' ? l.rejectedEmpty : null;
  const tabs: [Tab, string][] = [
    ['pending', l.tabPending],
    ['approved', l.tabApproved],
    ['rejected', l.tabRejected],
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.nav.learningInbox} description={l.subtitle} />
      <CaptureCard
        collections={collections}
        onReady={() => {
          setTab('pending');
          load();
        }}
        onFiled={(message) => {
          setNotice(message);
          loadCollections();
          load();
        }}
      />

      {notice && (
        <Alert tone="success" className="mt-4">
          {notice}
        </Alert>
      )}
      {error && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}

      <section aria-labelledby="inbox-list" className="mt-8">
        <h2 id="inbox-list" className="sr-only">
          {t.nav.learningInbox}
        </h2>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label={l.tabs} className="inline-flex rounded-xl border bg-surface p-1">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => {
                  setItems(null);
                  setNotice(null);
                  setTab(key);
                }}
                className={cn('rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground', tab === key && 'bg-accent-soft text-accent-soft-foreground hover:text-accent-soft-foreground')}
              >
                {label}
                {key === 'pending' && tab === 'pending' && items && items.length > 0 && <span className="ms-1">({items.length})</span>}
              </button>
            ))}
          </div>
          {ready.length > 1 && (
            <Button size="sm" variant="secondary" onClick={approveAll} loading={busyAll}>
              <CheckCheck aria-hidden /> {smart ? l.approveConfident : l.approveAll} ({ready.length})
            </Button>
          )}
        </div>
        {items === null && !error && (
          <div className="space-y-3" aria-busy>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        )}
        {items?.length === 0 &&
          (emptyText ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            <Card className="flex flex-col items-center px-6 py-10 text-center">
              <InboxIcon className="size-8 text-muted-foreground" aria-hidden />
              <h3 className="mt-3 font-semibold">{l.emptyTitle}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{l.emptyBody}</p>
            </Card>
          ))}
        {groups.map(([title, list]) =>
          list.length === 0 ? null : (
            <div key={title ?? 'all'} className="mb-6">
              {title && <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{title} ({list.length})</h3>}
              <ul className="space-y-3">
                {list.map((item) => (
                  <li key={item.id}>{item.status === 'pending' ? <ItemCard item={item} trails={trails} onDone={done} onChange={replace} /> : <DecidedCard item={item} />}</li>
                ))}
              </ul>
            </div>
          ),
        )}
      </section>
    </div>
  );
}

function DecidedCard({ item }: { item: InboxItemDto }) {
  const { t } = useI18n();
  const l = t.learn;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-2 p-4" data-testid="inbox-item">
      <div className="min-w-0">
        <p className="font-medium" dir="auto">
          {item.term}
        </p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {item.category && <CategoryBadge category={item.category} />}
          {item.autoApproved && <Badge tone="accent">{l.autoSaved}</Badge>}
        </div>
      </div>
      {item.entryId && (
        <Link href={`/notebook/${item.entryId}`} className="inline-flex items-center gap-1 text-sm font-medium text-accent-soft-foreground underline-offset-2 hover:underline">
          {l.openEntry} <ExternalLink className="size-3.5 rtl:-scale-x-100" aria-hidden />
        </Link>
      )}
    </Card>
  );
}

function CaptureCard({ collections, onReady, onFiled }: { collections: Collection[]; onReady: () => void; onFiled: (message: string) => void }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const l = t.learn;
  const aiEnabled = useAiEnabled();
  const [capture, setCapture] = useState<CaptureDto | null>(null);
  const [reused, setReused] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const im = t.importFile;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Poll while the text is being read.
  useEffect(() => {
    if (capture?.status !== 'processing') return;
    const id = setInterval(() => {
      api.request<CaptureDto>(`/capture/${capture.id}`).then((c) => {
        setCapture(c);
        // A long file shows its items part by part.
        if (c.status !== 'processing' || c.progress.done !== capture.progress.done) onReady();
      }, () => undefined);
    }, 1500);
    return () => clearInterval(id);
  }, [api, capture, onReady]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = String(f.get('text') ?? '').trim();
    const sourceTitle = String(f.get('sourceTitle') ?? '').trim();
    const collectionId = String(f.get('collectionId') ?? '');
    const file = f.get('file');
    const hasFile = file instanceof File && file.size > 0;
    if (!text && !hasFile) return setError(t.errors.field.required);
    setBusy(true);
    setError(null);
    try {
      let r: { capture: CaptureDto; reused: boolean };
      if (hasFile) {
        // File import (D-057): the server reads the text out of the file.
        const body = new FormData();
        body.append('file', file);
        if (sourceTitle) body.append('sourceTitle', sourceTitle);
        if (collectionId) body.append('collectionId', collectionId);
        r = await api.request<{ capture: CaptureDto; reused: boolean }>('/capture/file', { method: 'POST', body });
      } else {
        r = await api.request<{ capture: CaptureDto; reused: boolean }>('/capture', { method: 'POST', body: { text, ...(sourceTitle ? { sourceTitle } : {}), ...(collectionId ? { collectionId } : {}) } });
      }
      setCapture(r.capture);
      setReused(r.reused);
      if (r.capture.status !== 'processing') onReady();
      if (!r.reused) {
        formRef.current?.reset();
        setFileName(null);
      }
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!capture) return;
    try {
      setCapture(await api.request<CaptureDto>(`/capture/${capture.id}/cancel`, { method: 'POST', body: {} }));
      onReady();
    } catch (err) {
      setError(errorMessage(err, t));
    }
  }

  async function retry() {
    if (!capture) return;
    try {
      setCapture(await api.request<CaptureDto>(`/capture/${capture.id}/retry`, { method: 'POST', body: {} }));
    } catch (err) {
      setError(errorMessage(err, t));
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold">
        <Sparkles className="size-4 text-accent-soft-foreground" aria-hidden /> {l.captureTitle}
      </h2>
      {aiEnabled === false && <p className="mt-1 text-sm text-muted-foreground">{l.aiOff}</p>}
      <form ref={formRef} onSubmit={submit} noValidate className="mt-4 space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <TextareaField label={l.text} name="text" rows={5} maxLength={CAPTURE_TEXT_MAX} placeholder={l.textPlaceholder} dir="auto" />
        <div>
          <label htmlFor="capture-file" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">
            <FileUp className="size-4" aria-hidden /> {im.label}
          </label>
          <input
            id="capture-file"
            name="file"
            type="file"
            accept={IMPORT_ACCEPT}
            aria-describedby="capture-file-hint"
            onChange={(e) => setFileName(e.currentTarget.files?.[0]?.name ?? null)}
            className="block w-full text-sm text-muted-foreground file:me-3 file:rounded-lg file:border file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground hover:file:bg-surface-2"
          />
          <p id="capture-file-hint" className="mt-1 text-xs text-muted-foreground">
            {fileName ? im.chosen(fileName) : im.hint}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={l.source} name="sourceTitle" maxLength={200} placeholder={l.sourcePlaceholder} dir="auto" />
          <SelectField label={l.collection} name="collectionId" placeholder={l.noCollection} options={flattenTree(buildTree(collections)).map(({ node, trail }) => ({ value: node.id, label: trail.join(' › ') }))} />
        </div>
        <Button type="submit" loading={busy || capture?.status === 'processing'}>
          {l.find}
        </Button>
      </form>
      {capture?.status === 'ready' && capture.collectionSuggestion && !capture.collectionSuggestion.applied && (
        <CollectionSuggestionCard
          key={capture.id}
          capture={{ ...capture, collectionSuggestion: capture.collectionSuggestion }}
          onApplied={(c, message) => {
            setCapture(c);
            onFiled(message);
          }}
        />
      )}
      <div role="status" aria-live="polite" className="mt-3 text-sm">
        {capture?.status === 'processing' &&
          (capture.progress.total > 1 ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-muted-foreground">{im.readingPart(capture.progress.done + 1, capture.progress.total)}</span>
              <progress className="h-1.5 w-32 accent-[var(--accent)]" value={capture.progress.done} max={capture.progress.total} aria-hidden />
              <Button size="sm" variant="secondary" onClick={stop}>
                <Square aria-hidden /> {im.stop}
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">{l.reading}</p>
          ))}
        {capture?.status === 'cancelled' && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-foreground">{im.stopped(capture.progress.done, capture.progress.total)}</span>
            <Button size="sm" variant="secondary" onClick={retry}>
              <RotateCcw aria-hidden /> {im.resume}
            </Button>
          </div>
        )}
        {capture?.status === 'ready' && <p className="text-muted-foreground">{reused ? l.sameText : [l.found(capture.itemCount), capture.autoSaved ? l.autoSavedN(capture.autoSaved) : ''].filter(Boolean).join(' ')}</p>}
        {capture?.status === 'failed' && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-foreground">{capture.progress.done > 0 && (capture.error === 'PLAN_LIMIT' || capture.error === 'AI_RATE_LIMITED') ? im.limit : l.failed}</span>
            <Button size="sm" variant="secondary" onClick={retry}>
              <RotateCcw aria-hidden /> {capture.progress.done > 0 ? im.resume : l.retry}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function ItemCard({ item, trails, onDone, onChange }: { item: InboxItemDto; trails: Map<string, string>; onDone: (id: string, message: string) => void; onChange: (i: InboxItemDto, message?: string) => void }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const l = t.learn;
  const aiEnabled = useAiEnabled();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'reject' | 'save' | 'regenerate' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const field = meaningField(item.category);
  const meaning = field ? (item.data[field] as string | undefined) : undefined;

  async function act(kind: 'approve' | 'reject', addToExisting = false) {
    setBusy(kind);
    setError(null);
    try {
      await api.request<InboxItemDto>(`/inbox/${item.id}/${kind}`, { method: 'POST', body: kind === 'approve' ? { addToExisting } : {} });
      onDone(item.id, kind === 'reject' ? l.rejected(item.term) : addToExisting ? l.addedContext(item.duplicateOf?.term ?? item.term) : l.approved(item.term));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INBOX_CATEGORY_REQUIRED') setEditing(true);
      setError(errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  }

  async function regenerate() {
    setBusy('regenerate');
    setError(null);
    try {
      onChange(await api.request<InboxItemDto>(`/inbox/${item.id}/regenerate`, { method: 'POST', body: {} }), l.regenerated(item.term));
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const category = (String(f.get('category') ?? '') || null) as CategorySlug | null;
    const term = String(f.get('term') ?? '').trim();
    const sentence = String(f.get('sentence') ?? '').trim();
    const value = String(f.get('meaning') ?? '').trim();
    const nextField = meaningField(category);
    const data = { ...(category === item.category ? item.data : {}) } as Record<string, unknown>;
    if (nextField) {
      if (value) data[nextField] = value;
      else delete data[nextField];
    }
    setBusy('save');
    setError(null);
    try {
      const updated = await api.request<InboxItemDto>(`/inbox/${item.id}`, { method: 'PATCH', body: { term, sentence: sentence || null, ...(category ? { category, data } : {}) } });
      onChange(updated);
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(null);
    }
  }

  if (editing) {
    return (
      <Card className="p-4 sm:p-5">
        <form onSubmit={save} noValidate className="space-y-3">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label={l.term} name="term" defaultValue={item.term} required maxLength={1000} dir="auto" autoFocus />
          <SelectField label={l.category} name="category" defaultValue={item.category ?? ''} placeholder={l.chooseCategory} options={CATEGORY_SLUGS.map((c) => ({ value: c, label: t.categories[c].name }))} />
          <Field label={item.category === 'common_mistakes' ? l.correct : l.meaning} name="meaning" defaultValue={meaning ?? ''} maxLength={1000} dir="auto" />
          <TextareaField label={l.sentence} name="sentence" defaultValue={item.sentence ?? ''} rows={2} maxLength={1000} dir="auto" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(false)} disabled={busy === 'save'}>
              {l.cancel}
            </Button>
            <Button type="submit" size="sm" loading={busy === 'save'}>
              {l.save}
            </Button>
          </div>
        </form>
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-5" data-testid="inbox-item">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-semibold" dir="auto">
          {item.term}
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {item.category ? <CategoryBadge category={item.category} /> : <Badge tone="warning">{l.chooseCategory}</Badge>}
          {item.source === 'quick_add' && <Badge tone="muted">{l.quickAddDraft}</Badge>}
          {item.lowConfidence && <Badge tone="warning">{l.checkThis}</Badge>}
          {item.duplicateOf && (
            <Link href={`/notebook/${item.duplicateOf.id}`} className="rounded-full">
              <Badge tone="accent">{l.inNotebook}</Badge>
            </Link>
          )}
        </div>
      </div>
      {meaning && (
        <p className="mt-1 text-sm" dir="auto">
          {meaning}
        </p>
      )}
      {item.sentence && (
        <blockquote className="mt-2 border-s-2 ps-3 text-sm text-muted-foreground" dir="auto">
          {item.sentence}
        </blockquote>
      )}
      {item.sourceTitle && <p className="mt-1 text-xs text-muted-foreground">{l.from(item.sourceTitle)}</p>}
      {item.collectionIds.some((id) => trails.has(id)) && (
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <FolderTree className="size-3.5" aria-hidden />
          <span className="sr-only">{t.collections.title}: </span>
          {item.collectionIds
            .filter((id) => trails.has(id))
            .map((id) => (
              <span key={id} dir="auto" className="rounded-full bg-surface-2 px-2 py-0.5 text-foreground">
                {trails.get(id)}
              </span>
            ))}
        </p>
      )}
      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {item.duplicateOf ? (
          <Button size="sm" onClick={() => act('approve', true)} loading={busy === 'approve'}>
            <Check aria-hidden /> {l.addAsContext}
          </Button>
        ) : (
          <Button size="sm" onClick={() => act('approve')} loading={busy === 'approve'} aria-label={`${l.approve}: ${item.term}`}>
            <Check aria-hidden /> {l.approve}
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => setEditing(true)} aria-label={`${l.edit}: ${item.term}`}>
          <Pencil aria-hidden /> {l.edit}
        </Button>
        {aiEnabled !== false && item.category && (
          <Button size="sm" variant="secondary" onClick={regenerate} loading={busy === 'regenerate'} aria-label={`${item.userEdited ? l.fillWithAi : l.regenerate}: ${item.term}`}>
            <Wand2 aria-hidden /> {item.userEdited ? l.fillWithAi : l.regenerate}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => act('reject')} loading={busy === 'reject'} aria-label={`${l.reject}: ${item.term}`}>
          <X aria-hidden /> {l.reject}
        </Button>
      </div>
    </Card>
  );
}
