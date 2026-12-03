'use client';

import { Combine } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DuplicateCandidate } from '@/components/duplicate-hint';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import type { Entry } from '@/lib/vocabulary';

/**
 * Other entries that look like this one (exact, another form, or similar; D-054), each of
 * which can be merged into it (D-055). Shows nothing when there are none.
 */
export function PossibleDuplicates({ entry, onMerged }: { entry: Entry; onMerged: (term: string) => void }) {
  const t = useT();
  const d = t.dupes;
  const { api } = useAuth();
  const [items, setItems] = useState<DuplicateCandidate[]>([]);
  const [merging, setMerging] = useState<DuplicateCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.request<{ candidates: DuplicateCandidate[] }>('/vocabulary/duplicates', { method: 'POST', body: { category: entry.category, term: entry.term, excludeId: entry.id } }).then(
      (r) => alive && setItems(r.candidates),
      () => alive && setItems([]),
    );
    return () => {
      alive = false;
    };
  }, [api, entry.id, entry.term, entry.category]);

  async function merge() {
    if (!merging) return;
    setBusy(true);
    setError(null);
    try {
      await api.request<Entry>(`/vocabulary/${entry.id}/merge`, { method: 'POST', body: { sourceId: merging.id } });
      setItems((xs) => xs.filter((x) => x.id !== merging.id));
      onMerged(merging.term);
      setMerging(null);
    } catch (e) {
      setError(errorMessage(e, t));
      setMerging(null);
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0 && !error) return null;
  return (
    <section aria-labelledby="dupes-title">
      <h2 id="dupes-title" className="mb-3 text-lg font-semibold">
        {d.possibleTitle}
      </h2>
      <Card className="p-5 sm:p-6">
        <p className="text-sm text-muted-foreground">{d.possibleHint}</p>
        {error && (
          <Alert tone="error" className="mt-3">
            {error}
          </Alert>
        )}
        <ul className="mt-3 divide-y">
          {items.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <Link href={`/notebook/${c.id}`} dir="auto" className="font-medium underline underline-offset-2">
                  {c.term}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {t.categories[c.category]?.name ?? c.category} · {d.layers[c.layer]}
                </p>
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={() => setMerging(c)} aria-label={d.mergeLabel(c.term)}>
                <Combine className="size-4" aria-hidden />
                {d.mergeHere}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      <ConfirmDialog open={!!merging} title={d.mergeTitle} confirmLabel={d.mergeHere} cancelLabel={t.common.cancel} busy={busy} onConfirm={merge} onCancel={() => setMerging(null)}>
        {merging ? d.mergeBody(merging.term, entry.term) : null}
      </ConfirmDialog>
    </section>
  );
}
