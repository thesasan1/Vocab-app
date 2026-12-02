'use client';

import { CATEGORY_SLUGS } from '@vocab/shared';
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, ChevronLeft, Dumbbell, FolderTree, Pencil, Plus, Repeat2, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AddWordsDialog } from '@/components/collections/add-words-dialog';
import { CollectionFormDialog } from '@/components/collections/collection-form';
import { EntryRow } from '@/components/entry-row';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Collection, CollectionDetail } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';
import { localToday, type Entry, type EntryPage } from '@/lib/vocabulary';

const PAGE = 30;

export default function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const c = t.collections;
  const router = useRouter();
  const [detail, setDetail] = useState<CollectionDetail | null>(null);
  const [all, setAll] = useState<Collection[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nested, setNested] = useState(true);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'edit' | 'sub' | 'add' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [due, setDue] = useState<number | null>(null);
  const today = localToday();

  const load = useCallback(() => {
    api.request<CollectionDetail>(`/collections/${id}`).then(
      (d) => {
        setDetail(d);
        setMissing(false);
      },
      (e) => (e instanceof ApiError && e.status === 404 ? setMissing(true) : setError(errorMessage(e, t))),
    );
    api.request<Collection[]>('/collections?archived=include').then(setAll, () => undefined);
    api.request<{ counts: { total: number } }>(`/reviews/today?collectionIds=${id}`).then((q) => setDue(q.counts.total), () => setDue(null));
  }, [api, id, t]);

  const loadEntries = useCallback(
    (after?: string) => {
      const q = new URLSearchParams({ collectionId: id, nested: String(nested), limit: String(PAGE) });
      if (after) q.set('cursor', after);
      api.request<EntryPage>(`/vocabulary?${q}`).then(
        (p) => {
          setEntries((prev) => (after && prev ? [...prev, ...p.items] : p.items));
          setCursor(p.nextCursor);
        },
        (e) => setError(errorMessage(e, t)),
      );
    },
    [api, id, nested, t],
  );

  useEffect(load, [load]);
  useEffect(() => loadEntries(), [loadEntries]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  async function moveChild(index: number, delta: -1 | 1) {
    if (!detail) return;
    const ids = detail.children.map((ch) => ch.id);
    const j = index + delta;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    await act(() => api.request('/collections/reorder', { method: 'POST', body: { parentId: detail.id, orderedIds: ids } }));
    load();
  }

  if (missing) {
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="px-6 py-14 text-center">
          <h1 className="text-lg font-semibold">{t.notFound.title}</h1>
          <Button asChild variant="secondary" className="mt-6">
            <Link href="/collections">{c.back}</Link>
          </Button>
        </Card>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-28" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  const cats = CATEGORY_SLUGS.filter((s) => detail.stats.byCategory[s]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav aria-label={c.breadcrumbs}>
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link href="/collections" className="inline-flex items-center gap-1 hover:text-foreground">
              <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden /> {c.back}
            </Link>
          </li>
          {detail.breadcrumbs.map((b) => (
            <li key={b.id} className="flex items-center gap-1">
              <span aria-hidden>›</span>
              <Link href={`/collections/${b.id}`} dir="auto" className="hover:text-foreground">
                {b.name}
              </Link>
            </li>
          ))}
          <li className="flex items-center gap-1">
            <span aria-hidden>›</span>
            <span aria-current="page" dir="auto" className="font-medium text-foreground">
              {detail.name}
            </span>
          </li>
        </ol>
      </nav>

      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent-soft text-2xl text-accent-soft-foreground">
            {detail.icon ?? <FolderTree className="size-7" />}
          </span>
          <div className="min-w-0 flex-1">
            <h1 dir="auto" className="text-2xl font-semibold tracking-tight">
              {detail.name}
            </h1>
            {detail.description && (
              <p dir="auto" className="mt-1 text-[15px] text-muted-foreground">
                {detail.description}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <Badge tone="accent">{c.words(detail.totalCount)}</Badge>
              {cats.map((s) => (
                <Badge key={s} tone="muted">
                  {t.categories[s].short} · {fmt.num(detail.stats.byCategory[s]!)}
                </Badge>
              ))}
              {detail.archived && <Badge tone="warning">{c.archived}</Badge>}
            </div>
          </div>
        </div>
        {detail.archived && <p className="mt-4 text-sm text-muted-foreground">{c.archivedNote}</p>}
        {error && (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        )}
        {detail.totalCount > 0 && (
          <div className="mt-5 flex flex-wrap gap-2">
            <Button size="sm" variant={due ? 'primary' : 'secondary'} asChild>
              <Link href={`/review?collection=${detail.id}`}>
                <Repeat2 aria-hidden /> {t.scope.review}
                {due !== null && <span className="font-normal">· {t.scope.due(due)}</span>}
              </Link>
            </Button>
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/practice?collection=${detail.id}`}>
                <Dumbbell aria-hidden /> {t.scope.practice}
              </Link>
            </Button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={c.actions}>
          <Button size="sm" variant={detail.totalCount > 0 ? 'secondary' : 'primary'} onClick={() => setDialog('add')}>
            <Plus aria-hidden /> {c.addWords}
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <Link href={`/notebook/new?collection=${detail.id}`}>{c.newWordHere}</Link>
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setDialog('sub')}>
            <FolderTree aria-hidden /> {c.newSub}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDialog('edit')}>
            <Pencil aria-hidden /> {c.edit}
          </Button>
          <Button size="sm" variant="ghost" loading={busy} onClick={() => act(async () => setDetail(await api.request<CollectionDetail>(`/collections/${detail.id}/${detail.archived ? 'restore' : 'archive'}`, { method: 'POST' })))}>
            {detail.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />} {detail.archived ? c.restore : c.archive}
          </Button>
          <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDialog('delete')}>
            <Trash2 aria-hidden /> {c.delete}
          </Button>
        </div>
      </Card>

      {detail.children.length > 0 && (
        <section aria-labelledby="subs-title">
          <h2 id="subs-title" className="mb-3 text-lg font-semibold">
            {c.subCollections}
          </h2>
          <Card className="p-2">
            <ul>
              {detail.children.map((ch, i) => (
                <li key={ch.id} className="flex items-center gap-1 rounded-xl pe-1 hover:bg-surface-2">
                  <Link href={`/collections/${ch.id}`} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-2.5">
                    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-base text-accent-soft-foreground">
                      {ch.icon ?? <FolderTree className="size-4" />}
                    </span>
                    <span dir="auto" className="truncate font-medium">
                      {ch.name}
                    </span>
                    {ch.archived && <Badge tone="muted">{c.archived}</Badge>}
                    <span className="ms-auto shrink-0 text-sm text-muted-foreground">{c.words(ch.totalCount)}</span>
                  </Link>
                  <Button variant="ghost" size="icon" className="size-9" disabled={i === 0 || busy} aria-label={c.moveUp(ch.name)} onClick={() => moveChild(i, -1)}>
                    <ArrowUp className="size-4" aria-hidden />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-9" disabled={i === detail.children.length - 1 || busy} aria-label={c.moveDown(ch.name)} onClick={() => moveChild(i, 1)}>
                    <ArrowDown className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <section aria-labelledby="words-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="words-title" className="text-lg font-semibold">
            {c.wordsHere}
          </h2>
          {detail.children.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" className="switch" checked={nested} onChange={(e) => setNested(e.target.checked)} />
              {c.includeNested}
            </label>
          )}
        </div>
        {!entries ? (
          <div className="space-y-2">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : entries.length === 0 ? (
          <Card className="px-6 py-10 text-center text-sm text-muted-foreground">{c.noWords}</Card>
        ) : (
          <ul className="space-y-2.5" data-testid="collection-entries">
            {entries.map((e) => (
              <li key={e.id}>
                <EntryRow
                  entry={e}
                  today={today}
                  action={
                    !nested || detail.children.length === 0 ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={c.remove(e.term)}
                        onClick={() =>
                          act(async () => {
                            await api.request(`/collections/${detail.id}/entries/remove`, { method: 'POST', body: { entryIds: [e.id] } });
                            setEntries((list) => list?.filter((x) => x.id !== e.id) ?? null);
                            load();
                          })
                        }
                      >
                        <X className="size-4" aria-hidden />
                      </Button>
                    ) : undefined
                  }
                />
              </li>
            ))}
          </ul>
        )}
        {cursor && (
          <div className="mt-4 flex justify-center">
            <Button variant="secondary" onClick={() => loadEntries(cursor)}>
              {t.notebook.loadMore}
            </Button>
          </div>
        )}
      </section>

      <CollectionFormDialog
        open={dialog === 'edit' || dialog === 'sub'}
        all={all}
        editing={dialog === 'edit' ? detail : null}
        defaultParentId={dialog === 'sub' ? detail.id : undefined}
        onClose={() => setDialog(null)}
        onSaved={(saved) => {
          setDialog(null);
          if (dialog === 'sub') router.push(`/collections/${saved.id}`);
          else load();
        }}
      />
      <AddWordsDialog
        open={dialog === 'add'}
        collectionId={detail.id}
        onClose={() => setDialog(null)}
        onAdded={() => {
          setDialog(null);
          load();
          loadEntries();
        }}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title={c.deleteTitle(detail.name)}
        confirmLabel={c.delete}
        cancelLabel={c.cancel}
        danger
        busy={busy}
        onCancel={() => setDialog(null)}
        onConfirm={() =>
          act(async () => {
            await api.request(`/collections/${detail.id}`, { method: 'DELETE' });
            router.replace(detail.parentId ? `/collections/${detail.parentId}` : '/collections');
          })
        }
      >
        {c.deleteBody}
      </ConfirmDialog>
    </div>
  );
}
