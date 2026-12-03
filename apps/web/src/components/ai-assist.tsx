'use client';

import type { CategorySlug } from '@vocab/shared';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { useState, type RefObject } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useAiEnabled } from '@/lib/use-ai-status';
import { cn } from '@/lib/utils';
import { CATEGORY_FIELDS, toEntryData, type FormValues } from '@/lib/vocabulary';

interface Suggestion {
  requestId: string;
  provider: { name: string; mock: boolean };
  suggestions: Record<string, unknown>;
  rejected: { field: string; reason: string }[];
  ambiguity: string | null;
  fields: string[];
}

type State = { name: 'idle' } | { name: 'loading' } | { name: 'error'; message: string } | { name: 'preview'; result: Suggestion; selected: Set<string> } | { name: 'applied'; count: number };

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** Reads a data field's current value from the (uncontrolled) form. */
function fieldControl(form: HTMLFormElement, name: string): Control | null {
  return form.elements.namedItem(`data.${name}`) as Control | null;
}

function currentValues(form: HTMLFormElement, category: CategorySlug): FormValues {
  const out: FormValues = {};
  for (const f of CATEGORY_FIELDS[category]) out[f.name] = fieldControl(form, f.name)?.value ?? '';
  return out;
}

const display = (v: unknown) => (Array.isArray(v) ? v.join(' · ') : String(v));

/**
 * AI-assisted filling (AGENTS.md §7): asks for the empty fields, shows an
 * editable-before-use preview, and only writes the fields the learner selects.
 * A field that already has text is never replaced unless explicitly ticked.
 */
export function AiAssist({ formRef, category, onExpand }: { formRef: RefObject<HTMLFormElement | null>; category: CategorySlug; onExpand: () => void }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const [state, setState] = useState<State>({ name: 'idle' });
  const aiEnabled = useAiEnabled();

  async function request(fields?: string[]) {
    const form = formRef.current;
    if (!form) return;
    const term = String(new FormData(form).get('term') ?? '').trim();
    if (!term) return setState({ name: 'error', message: t.ai.needTerm });
    const existing = toEntryData(category, currentValues(form, category));
    setState({ name: 'loading' });
    try {
      const result = await api.request<Suggestion>('/ai/suggest-entry', { method: 'POST', body: { category, term, mode: 'hybrid', existing, ...(fields ? { fields } : {}) } });
      const values = currentValues(form, category);
      // Pre-select suggestions for empty fields only; replacing text is an explicit choice.
      const selected = new Set(Object.keys(result.suggestions).filter((k) => !values[k]?.trim()));
      setState({ name: 'preview', result, selected });
    } catch (e) {
      setState({ name: 'error', message: errorMessage(e, t) });
    }
  }

  function apply() {
    if (state.name !== 'preview' || !formRef.current) return;
    let count = 0;
    let secondary = false;
    for (const name of state.selected) {
      const el = fieldControl(formRef.current, name);
      const v = state.result.suggestions[name];
      if (!el || v === undefined) continue;
      el.value = Array.isArray(v) ? v.join('\n') : String(v);
      el.dataset.ai = 'true';
      // Kept after edits: the server compares it with the saved value to record provenance (D-053).
      el.dataset.aiValue = el.value;
      el.addEventListener('input', () => delete el.dataset.ai, { once: true });
      el.addEventListener('change', () => delete el.dataset.ai, { once: true });
      if (!CATEGORY_FIELDS[category].find((f) => f.name === name)?.primary) secondary = true;
      count++;
    }
    if (secondary) onExpand();
    setState({ name: 'applied', count });
  }

  const toggle = (name: string) =>
    setState((s) => {
      if (s.name !== 'preview') return s;
      const selected = new Set(s.selected);
      if (selected.has(name)) selected.delete(name);
      else selected.add(name);
      return { ...s, selected };
    });

  const values = formRef.current ? currentValues(formRef.current, category) : {};
  if (aiEnabled === false) return null;

  return (
    <div className="space-y-3" data-testid="ai-assist">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => request()} loading={state.name === 'loading'}>
          <Sparkles className="text-accent" aria-hidden /> {state.name === 'loading' ? t.ai.thinking : t.ai.suggest}
        </Button>
      </div>
      <div aria-live="polite">
        {state.name === 'error' && <Alert tone="error">{state.message}</Alert>}
        {state.name === 'applied' && <Alert tone="success">{t.ai.applied(state.count)}</Alert>}
      </div>
      {state.name === 'preview' && (
        <section aria-labelledby="ai-preview-title" className="animate-enter rounded-2xl border border-accent/30 bg-accent-soft/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="ai-preview-title" className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="size-4 text-accent" aria-hidden /> {t.ai.previewTitle}
            </h3>
            {state.result.provider.mock && <Badge tone="warning">{t.ai.mock}</Badge>}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t.ai.previewHint}</p>
          {state.result.ambiguity && (
            <Alert className="mt-3">
              <span className="font-medium">{t.ai.ambiguity}:</span> <bdi dir="ltr">{state.result.ambiguity}</bdi>
            </Alert>
          )}
          {Object.keys(state.result.suggestions).length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t.ai.nothingToFill}</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {CATEGORY_FIELDS[category]
                .filter((f) => state.result.suggestions[f.name] !== undefined)
                .map((f) => {
                  const v = state.result.suggestions[f.name];
                  const replaces = !!values[f.name]?.trim();
                  return (
                    <li key={f.name}>
                      <label className={cn('flex cursor-pointer items-start gap-3 rounded-xl border bg-surface px-3 py-2.5', state.selected.has(f.name) && 'border-accent/50')}>
                        <input type="checkbox" checked={state.selected.has(f.name)} onChange={() => toggle(f.name)} className="mt-1 size-4 shrink-0 accent-[var(--accent)]" aria-describedby={replaces ? `ai-replaces-${f.name}` : undefined} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                            {t.fields[f.name]}
                            {replaces && (
                              <Badge tone="warning">
                                <span id={`ai-replaces-${f.name}`}>{t.ai.replaces}</span>
                              </Badge>
                            )}
                          </span>
                          <span dir={f.fa ? 'rtl' : 'ltr'} lang={f.fa ? 'fa' : 'en'} className="mt-0.5 block break-words text-sm">
                            {f.options ? (t.options[String(v)] ?? String(v)) : display(v)}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
            </ul>
          )}
          {state.result.rejected.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{t.ai.dropped(state.result.rejected.length)}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={apply} disabled={state.selected.size === 0}>
              {t.ai.useSelected}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => request(state.selected.size ? [...state.selected] : state.result.fields)}>
              <RefreshCw aria-hidden /> {t.ai.regenerate}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setState({ name: 'idle' })}>
              <X aria-hidden /> {t.ai.dismiss}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
