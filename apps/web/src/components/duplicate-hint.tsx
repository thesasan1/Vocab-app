'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { CategorySlug } from '@vocab/shared';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { useAiEnabled } from '@/lib/use-ai-status';

export interface DuplicateCandidate {
  id: string;
  term: string;
  category: CategorySlug;
  layer: 'exact' | 'variant' | 'similar';
  score: number;
  aiSame?: boolean;
  aiReason?: string;
}

const DEBOUNCE_MS = 500;

/**
 * Layered duplicate check while typing the term (D-054). Advice only: it never blocks saving
 * (the exact same term in the same category is still refused by the server on save).
 */
export function DuplicateHint({ formRef, category, excludeId, initialTerm }: { formRef: RefObject<HTMLFormElement | null>; category: CategorySlug; excludeId?: string; initialTerm?: string }) {
  const t = useT();
  const { api } = useAuth();
  const aiEnabled = useAiEnabled();
  const [term, setTerm] = useState('');
  const [items, setItems] = useState<DuplicateCandidate[]>([]);
  const [asking, setAsking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const seq = useRef(0);
  const router = useRouter();
  const [example, setExample] = useState('');
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    const el = formRef.current?.querySelector<HTMLInputElement>('[name="term"]');
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onInput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setTerm(el.value.trim()), DEBOUNCE_MS);
    };
    el.addEventListener('input', onInput);
    // The learner's example sentence, which "Add my example there" saves as a context (D-055).
    const ex = formRef.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>('[name="data.example"], [name="data.correctSentence"]');
    const onExample = () => setExample(ex?.value.trim() ?? '');
    ex?.addEventListener('input', onExample);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('input', onInput);
      ex?.removeEventListener('input', onExample);
    };
  }, [formRef, category]);

  useEffect(() => {
    const id = ++seq.current;
    setAiError(null);
    if (term.length < 2 || (initialTerm !== undefined && term === initialTerm.trim())) {
      setItems([]);
      return;
    }
    api.request<{ candidates: DuplicateCandidate[] }>('/vocabulary/duplicates', { method: 'POST', body: { category, term, ...(excludeId ? { excludeId } : {}) } }).then(
      (r) => id === seq.current && setItems(r.candidates),
      () => id === seq.current && setItems([]),
    );
  }, [api, term, category, excludeId, initialTerm]);

  async function askAi() {
    const id = seq.current;
    setAsking(true);
    setAiError(null);
    try {
      const r = await api.request<{ candidates: DuplicateCandidate[] }>('/vocabulary/duplicates', { method: 'POST', body: { category, term, ai: true, ...(excludeId ? { excludeId } : {}) } });
      if (id === seq.current) setItems(r.candidates);
    } catch {
      setAiError(t.dupes.aiFailed);
    } finally {
      setAsking(false);
    }
  }

  async function addExample(entryId: string) {
    setAdding(entryId);
    setAiError(null);
    try {
      await api.request(`/vocabulary/${entryId}/occurrences`, { method: 'POST', body: { sentence: example, locator: {} } });
      router.push(`/notebook/${entryId}?context=added`);
    } catch (e) {
      setAiError(errorMessage(e, t));
      setAdding(null);
    }
  }

  if (items.length === 0) return null;
  const strong = items.some((c) => c.layer !== 'similar');
  const unjudged = items.some((c) => c.layer === 'similar' && c.aiSame === undefined);

  return (
    <div role="status" aria-live="polite" data-testid="duplicate-hint" className="rounded-xl border border-warning/50 bg-warning-soft/50 p-3 text-sm">
      <p className="font-medium">{strong ? t.dupes.already : t.dupes.similar}</p>
      <ul className="mt-2 space-y-1.5">
        {items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link href={`/notebook/${c.id}`} dir="auto" className="font-medium underline underline-offset-2">
              {c.term}
            </Link>
            <span className="text-xs text-muted-foreground">
              {t.categories[c.category]?.name ?? c.category} · {t.dupes.layers[c.layer]}
            </span>
            {example && c.layer !== 'similar' && (
              <Button type="button" size="sm" variant="secondary" onClick={() => addExample(c.id)} disabled={adding !== null}>
                {t.dupes.addExample}
              </Button>
            )}
            {c.aiSame !== undefined && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-xs text-foreground" title={c.aiReason}>
                <Sparkles className="size-3" aria-hidden />
                {c.aiSame ? t.dupes.aiSame : t.dupes.aiDifferent}
              </span>
            )}
          </li>
        ))}
      </ul>
      {unjudged && aiEnabled !== false && (
        <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={askAi} disabled={asking}>
          <Sparkles className="size-4" aria-hidden />
          {asking ? t.dupes.asking : t.dupes.askAi}
        </Button>
      )}
      {aiError && <p role="alert" className="mt-1 text-xs text-foreground">{aiError}</p>}
      <p className="mt-2 text-xs text-muted-foreground">{t.dupes.hint}</p>
    </div>
  );
}
