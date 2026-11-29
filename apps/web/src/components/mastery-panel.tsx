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
import { useT } from '@/lib/i18n';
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
  const t = useT();
  const id = useId();
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [sentence, setSentence] = useState('');
  const [errors, setErrors] = useState<{ sentence?: string; checks?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const missing = MASTERY_CHECKS.filter((c) => !checks[c]);
    const sentenceProblem = masterySentenceProblem(sentence, entry.term);
    const next = { checks: missing.length ? t.mastery.checksError : undefined, sentence: sentenceProblem ? t.mastery.sentence[sentenceProblem] : undefined };
    setErrors(next);
    setFormError(null);
    if (next.checks || next.sentence) return;

    const body = { meaningRecalled: true, structureUnderstood: true, usageDemonstrated: true, exampleSentence: sentence.trim() };
    const v = validate(masteryEvidenceSchema, body, t);
    if (!v.data) return setErrors({ sentence: v.errors.exampleSentence });
    setBusy(true);
    try {
      onConfirmed(await api.request<Entry>(`/archive/${entry.id}/confirm-mastery`, { method: 'POST', body: v.data }));
    } catch (err) {
      setFormError(err instanceof ApiError && err.code === 'MASTERY_CRITERIA_NOT_MET' ? t.mastery.notMet : errorMessage(err, t));
      setBusy(false);
    }
  }

  return (
    <Card className="overflow-hidden border-success/40">
      <div className="flex items-start gap-3 bg-success-soft/60 px-5 py-4 sm:px-6">
        <Award className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
        <div>
          <h2 className="font-semibold">{t.mastery.panelTitle}</h2>
          <p className="text-sm text-muted-foreground">{t.mastery.panelBody}</p>
        </div>
      </div>
      <form onSubmit={submit} noValidate className="space-y-5 p-5 sm:p-6">
        {formError && <Alert tone="error">{formError}</Alert>}
        <fieldset aria-describedby={errors.checks ? `${id}-checks-error` : undefined}>
          <legend className="mb-2 text-sm font-medium">{t.mastery.legend}</legend>
          <div className="space-y-2">
            {MASTERY_CHECKS.map((c) => (
              <label key={c} className="flex cursor-pointer items-start gap-3 rounded-xl border bg-surface px-3.5 py-3 text-sm transition-colors hover:bg-surface-2 has-[:checked]:border-success/50 has-[:checked]:bg-success-soft/40">
                <input
                  type="checkbox"
                  name={c}
                  checked={!!checks[c]}
                  onChange={(ev) => setChecks((x) => ({ ...x, [c]: ev.target.checked }))}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--success)]"
                />
                <span>
                  <span className="font-medium">{t.mastery.checks[c].label}</span>
                  <span className="block text-muted-foreground">{t.mastery.checks[c].hint}</span>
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
          label={t.mastery.sentenceLabel}
          name="exampleSentence"
          dir="auto"
          rows={2}
          maxLength={1000}
          value={sentence}
          onChange={(ev) => setSentence(ev.target.value)}
          hint={t.mastery.sentenceHint}
          error={errors.sentence}
        />
        <Button type="submit" loading={busy} className="w-full sm:w-auto">
          {t.mastery.submit}
        </Button>
      </form>
    </Card>
  );
}
