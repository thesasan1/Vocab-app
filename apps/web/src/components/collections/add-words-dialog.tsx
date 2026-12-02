'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import type { Entry, EntryPage } from '@/lib/vocabulary';

/** Search the notebook and add several entries to a collection at once. */
export function AddWordsDialog({ open, collectionId, onClose, onAdded }: { open: boolean; collectionId: string; onClose: () => void; onAdded: (count: number) => void }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const c = t.collections;
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Entry[] | null>(null);
  const [inside, setInside] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked(new Set());
    setError(null);
    api.request<EntryPage>(`/vocabulary?collectionId=${collectionId}&nested=false&limit=100`).then((p) => setInside(new Set(p.items.map((i) => i.id))), () => undefined);
  }, [open, api, collectionId]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ limit: '40', sort: 'updated_desc' });
      if (q.trim()) query.set('q', q.trim());
      api.request<EntryPage>(`/vocabulary?${query}`).then(
        (p) => alive && setItems(p.items),
        (e) => alive && setError(errorMessage(e, t)),
      );
    }, 200);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, q, api, t]);

  async function add() {
    if (picked.size === 0) return;
    setBusy(true);
    try {
      const r = await api.request<{ added: number }>(`/collections/${collectionId}/entries`, { method: 'POST', body: { entryIds: [...picked] } });
      onAdded(r.added);
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} busy={busy} title={c.addWordsTitle}>
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <label className="relative block">
          <span className="sr-only">{c.searchNotebook}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={c.searchNotebook} className="h-11 w-full rounded-xl border bg-surface ps-9 pe-3 text-sm focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15" />
        </label>
        <ul className="max-h-[46dvh] space-y-1 overflow-y-auto" data-testid="add-words-list">
          {!items
            ? [0, 1, 2].map((i) => (
                <li key={i}>
                  <Skeleton className="h-11" />
                </li>
              ))
            : items.map((e) => {
                const already = inside.has(e.id);
                return (
                  <li key={e.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-2 has-[:disabled]:cursor-default">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--accent)]"
                        disabled={already}
                        checked={already || picked.has(e.id)}
                        onChange={(ev) =>
                          setPicked((s) => {
                            const n = new Set(s);
                            if (ev.target.checked) n.add(e.id);
                            else n.delete(e.id);
                            return n;
                          })
                        }
                      />
                      <span dir="ltr" className="min-w-0 flex-1 truncate text-sm font-medium">
                        {e.term}
                      </span>
                      {already && <span className="shrink-0 text-xs text-muted-foreground">{c.alreadyIn}</span>}
                    </label>
                  </li>
                );
              })}
        </ul>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {c.cancel}
          </Button>
          <Button onClick={add} loading={busy} disabled={picked.size === 0}>
            {c.addSelected(picked.size)}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
