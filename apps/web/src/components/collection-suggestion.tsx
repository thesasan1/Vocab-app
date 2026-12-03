'use client';

import { FolderPlus, FolderTree } from 'lucide-react';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import type { CaptureDto, CollectionSuggestionDto } from '@/lib/inbox';

/**
 * Where the captured text could be filed (D-056): the learner ticks existing collections and,
 * if offered, a new chain to create. Nothing is filed or created until they press the button.
 */
export function CollectionSuggestionCard({ capture, onApplied }: { capture: CaptureDto & { collectionSuggestion: CollectionSuggestionDto }; onApplied: (c: CaptureDto, message: string) => void }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const s = capture.collectionSuggestion;
  const c = t.suggestCollections;
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(s.existing.filter((e) => s.preselected.includes(e.id) || e.confidence >= 0.8).map((e) => e.id)));
  const [create, setCreate] = useState(s.existing.length === 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const newPath = [...(s.create?.parentTrail ?? []), ...(s.create?.names ?? [])].join(' › ');

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.request<{ capture: CaptureDto; items: number }>(`/capture/${capture.id}/collections`, { method: 'POST', body: { collectionIds: [...chosen], create: !!s.create && create } });
      onApplied(r.capture, c.applied(r.items));
    } catch (e) {
      setError(errorMessage(e, t));
      setBusy(false);
    }
  }

  if (s.applied) return null;
  const toggle = (id: string) => setChosen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  return (
    <section aria-labelledby="suggest-collections" data-testid="collection-suggestion" className="mt-4 rounded-xl border bg-accent-soft/40 p-4">
      <h3 id="suggest-collections" className="flex items-center gap-2 text-sm font-semibold">
        <FolderTree className="size-4" aria-hidden /> {c.title}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">{c.hint}</p>
      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}
      <fieldset className="mt-3 space-y-2">
        <legend className="sr-only">{c.title}</legend>
        {s.existing.map((e) => (
          <label key={e.id} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={chosen.has(e.id)} onChange={() => toggle(e.id)} />
            <span dir="auto">{e.trail.join(' › ')}</span>
          </label>
        ))}
        {s.create && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={create} onChange={() => setCreate((v) => !v)} />
            <span>
              <FolderPlus className="me-1 inline size-4 align-text-bottom" aria-hidden />
              {c.createNew} <span dir="auto" className="font-medium">{newPath}</span>
            </span>
          </label>
        )}
      </fieldset>
      <Button size="sm" className="mt-3" onClick={apply} loading={busy} disabled={chosen.size === 0 && !(s.create && create)}>
        {c.apply}
      </Button>
    </section>
  );
}
