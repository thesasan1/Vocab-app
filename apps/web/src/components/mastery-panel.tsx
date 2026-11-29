'use client';

import { masteryEvidenceSchema } from '@vocab/shared';
import { Award } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TextareaField } from '@/components/ui/form-controls';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { validate } from '@/lib/form';
import { MASTERY_CHECKS, masterySentenceProblem } from '@/lib/mastery';
import type { Entry } from '@/lib/vocabulary';

/**
 * Mastery confirmation (AGENTS.md §9): after a completed active cycle the
 * learner confirms each criterion and writes a new sentence; the entry then
 * moves to the Archive with its own retention cycle.
 */
export function MasteryPanel({ entry, onConfirmed }: { entry: Entry; onConfirmed: (e: Entry) => void }) {
  const { api } = useAuth();
  const id = useId();
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [sentence, setSentence] = useState('');
  const [errors, setErrors] = useState<{ sentence?: string; checks?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const missing = MASTERY_CHECKS.filter((c) => !checks[c.name]);
    const sentenceProblem = masterySentenceProblem(sentence, entry.term);
    const next = { checks: missing.length ? 'Confirm each point honestly. If one isn’t true yet, keep reviewing for now.' : undefined, sentence: sentenceProblem ?? undefined };
    setErrors(next);
    setFormError(null);
    if (next.checks || next.sentence) return;

    const body = { meaningRecalled: true, structureUnderstood: true, usageDemonstrated: true, exampleSentence: sentence.trim() };
    const v = validate(masteryEvidenceSchema, body);
    if (!v.data) return setErrors({ sentence: v.errors.exampleSentence });
    setBusy(true);
    try {
      onConfirmed(await api.request<Entry>(`/archive/${entry.id}/confirm-mastery`, { method: 'POST', body: v.data }));
    } catch (err) {
      setFormError(err instanceof ApiError && err.code === 'MASTERY_CRITERIA_NOT_MET' ? 'Every point needs confirming, and the sentence needs at least three words.' : errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card className="overflow-hidden border-success/40">
      <div className="flex items-start gap-3 bg-success-soft/60 px-5 py-4 sm:px-6">
        <Award className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
        <div>
          <h2 className="font-semibold">Ready for your mastery check</h2>
          <p className="text-sm text-muted-foreground">You remembered it at every stage. Confirm you can really use it, and it moves to your Archive for occasional check-ins.</p>
        </div>
      </div>
      <form onSubmit={submit} noValidate className="space-y-5 p-5 sm:p-6">
        {formError && <Alert tone="error">{formError}</Alert>}
        <fieldset aria-describedby={errors.checks ? `${id}-checks-error` : undefined}>
          <legend className="mb-2 text-sm font-medium">Without looking at the details, can you…</legend>
          <div className="space-y-2">
            {MASTERY_CHECKS.map((c) => (
              <label key={c.name} className="flex cursor-pointer items-start gap-3 rounded-xl border bg-surface px-3.5 py-3 text-sm transition-colors hover:bg-surface-2 has-[:checked]:border-success/50 has-[:checked]:bg-success-soft/40">
                <input
                  type="checkbox"
                  name={c.name}
                  checked={!!checks[c.name]}
                  onChange={(ev) => setChecks((x) => ({ ...x, [c.name]: ev.target.checked }))}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--success)]"
                />
                <span>
                  <span className="font-medium">{c.label}</span>
                  <span className="block text-muted-foreground">{c.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.checks && (
            <p id={`${id}-checks-error`} className="mt-2 text-xs font-medium text-danger">
              {errors.checks}
            </p>
          )}
        </fieldset>
        <TextareaField
          label="Write a new sentence of your own using it"
          name="exampleSentence"
          dir="auto"
          rows={2}
          maxLength={1000}
          value={sentence}
          onChange={(ev) => setSentence(ev.target.value)}
          hint="Not one of your saved examples: a fresh sentence from your own life."
          error={errors.sentence}
        />
        <Button type="submit" loading={busy} className="w-full sm:w-auto">
          Confirm mastery and archive
        </Button>
      </form>
    </Card>
  );
}
