'use client';

import { createOccurrenceSchema } from '@vocab/shared';
import { ExternalLink, FolderTree, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { buildTree, flattenTree, parseClock, type Collection, type EntryCollection, type Occurrence } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';

/** The collections an entry belongs to, with a picker to change them. */
export function EntryCollectionsCard({ entryId, initial }: { entryId: string; initial: EntryCollection[] }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const c = t.collections;
  const [current, setCurrent] = useState(initial);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<Collection[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setCurrent(initial), [initial]);

  function openPicker() {
    setPicked(new Set(current.map((x) => x.id)));
    setError(null);
    setOpen(true);
    api.request<Collection[]>('/collections?archived=include').then(setAll, (e) => setError(errorMessage(e, t)));
  }

  async function save() {
    setBusy(true);
    try {
      setCurrent(await api.request<EntryCollection[]>(`/vocabulary/${entryId}/collections`, { method: 'PUT', body: { collectionIds: [...picked] } }));
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  const rows = useMemo(() => (all ? flattenTree(buildTree(all)) : []), [all]);

  return (
    <Card className="p-5" data-testid="entry-collections">
      <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <FolderTree className="size-4" aria-hidden /> {c.inCollections}
      </h2>
      {current.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{c.notInAny}</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {current.map((col) => (
            <li key={col.id}>
              <Link href={`/collections/${col.id}`} dir="auto" className="text-sm font-medium hover:underline">
                {col.trail.join(' › ')}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Button size="sm" variant="secondary" className="mt-4" onClick={openPicker}>
        {c.choose}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} busy={busy} title={c.chooseTitle}>
        <div className="space-y-3">
          {error && <Alert tone="error">{error}</Alert>}
          {all && rows.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {c.noCollections}{' '}
              <Link href="/collections" className="font-medium underline">
                {c.new}
              </Link>
            </p>
          )}
          <ul className="max-h-[50dvh] space-y-0.5 overflow-y-auto">
            {rows.map(({ node }) => (
              <li key={node.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl py-2 pe-2 hover:bg-surface-2" style={{ paddingInlineStart: `${0.5 + node.depth * 1.25}rem` }}>
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--accent)]"
                    checked={picked.has(node.id)}
                    onChange={(e) =>
                      setPicked((s) => {
                        const n = new Set(s);
                        if (e.target.checked) n.add(node.id);
                        else n.delete(node.id);
                        return n;
                      })
                    }
                  />
                  <span aria-hidden>{node.icon}</span>
                  <span dir="auto" className="min-w-0 flex-1 truncate text-sm">
                    {node.name}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              {c.cancel}
            </Button>
            <Button onClick={save} loading={busy} disabled={!all}>
              {c.save}
            </Button>
          </div>
        </div>
      </Dialog>
    </Card>
  );
}

/** Every context the entry was met in, with a form to add one. */
export function OccurrencesSection({ entryId }: { entryId: string }) {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const c = t.collections;
  const [items, setItems] = useState<Occurrence[] | null>(null);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<Collection[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | undefined>();

  const load = useCallback(() => {
    api.request<Occurrence[]>(`/vocabulary/${entryId}/occurrences`).then(setItems, (e) => setError(errorMessage(e, t)));
  }, [api, entryId, t]);
  useEffect(load, [load]);

  function openForm() {
    setError(null);
    setTimeError(undefined);
    setOpen(true);
    api.request<Collection[]>('/collections').then(setAll, () => undefined);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? '').trim();
    const num = (k: string) => (s(k) === '' ? undefined : Number(s(k)));
    const clock = s('time');
    const timestamp = clock ? parseClock(clock) : undefined;
    if (timestamp === null) {
      setTimeError(c.badTime);
      return;
    }
    setTimeError(undefined);
    const locator = Object.fromEntries(Object.entries({ season: num('season'), episode: num('episode'), page: num('page'), timestamp }).filter(([, v]) => v !== undefined));
    const body = {
      sentence: s('sentence') || undefined,
      source: s('source') ? { title: s('source'), kind: 'manual' as const } : undefined,
      url: s('url') || undefined,
      collectionId: s('collectionId') || undefined,
      locator,
    };
    const parsed = createOccurrenceSchema.safeParse(body);
    if (!parsed.success) {
      setError(t.errors.validation);
      return;
    }
    setBusy(true);
    try {
      await api.request(`/vocabulary/${entryId}/occurrences`, { method: 'POST', body });
      setOpen(false);
      load();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.request(`/vocabulary/${entryId}/occurrences/${id}`, { method: 'DELETE' });
      setItems((l) => l?.filter((x) => x.id !== id) ?? null);
    } catch (e) {
      setError(errorMessage(e, t));
    }
  }

  const collections = flattenTree(buildTree(all));

  return (
    <section aria-labelledby="contexts-title">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 id="contexts-title" className="text-lg font-semibold">
            {c.contexts}
          </h2>
          <p className="text-sm text-muted-foreground">{c.contextsHint}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={openForm}>
          <Plus aria-hidden /> {c.addContext}
        </Button>
      </div>
      {error && !open && (
        <Alert tone="error" className="mb-3">
          {error}
        </Alert>
      )}
      <Card className="p-5 sm:p-6" data-testid="occurrences">
        {!items ? null : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{c.noContexts}</p>
        ) : (
          <ul className="divide-y">
            {items.map((o) => {
              const where = c.locator(o.locator);
              return (
                <li key={o.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    {o.sentence && (
                      <p dir="auto" className="text-[15px]">
                        “{o.sentence}”
                      </p>
                    )}
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      {o.source && <span dir="auto" className="font-medium text-foreground">{o.source.title}</span>}
                      {where && <span>{where}</span>}
                      {o.collection && (
                        <Link href={`/collections/${o.collection.id}`} dir="auto" className="hover:underline">
                          {o.collection.name}
                        </Link>
                      )}
                      {o.url && (
                        <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 hover:underline">
                          <ExternalLink className="size-3" aria-hidden /> {c.link}
                        </a>
                      )}
                      <time dateTime={o.capturedAt}>{fmt.date(o.capturedAt)}</time>
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" className="size-9 shrink-0" aria-label={c.deleteContext} onClick={() => remove(o.id)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Dialog open={open} onClose={() => setOpen(false)} busy={busy} title={c.addContext}>
        <form onSubmit={submit} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <TextareaField label={c.sentence} name="sentence" rows={2} maxLength={1000} dir="auto" />
          <Field label={c.source} name="source" maxLength={200} hint={c.sourceHint} dir="auto" />
          <div className="grid grid-cols-3 gap-3">
            <Field label={c.season} name="season" type="number" inputMode="numeric" min={0} />
            <Field label={c.episode} name="episode" type="number" inputMode="numeric" min={0} />
            <Field label={c.page} name="page" type="number" inputMode="numeric" min={0} />
          </div>
          <Field label={c.time} name="time" placeholder="12:34" dir="ltr" error={timeError} />
          <Field label={c.link} name="url" type="url" dir="ltr" placeholder="https://" />
          {collections.length > 0 && <SelectField label={c.collection} name="collectionId" placeholder={c.none} options={collections.map(({ node, trail }) => ({ value: node.id, label: trail.join(' › ') }))} />}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              {c.cancel}
            </Button>
            <Button type="submit" loading={busy}>
              {c.save}
            </Button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}
