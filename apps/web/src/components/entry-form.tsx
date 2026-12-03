'use client';

import { CATEGORY_SLUGS, TERM_MAX, createEntrySchema, type CategorySlug } from '@vocab/shared';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { AiAssist } from '@/components/ai-assist';
import { DuplicateHint } from '@/components/duplicate-hint';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { validate } from '@/lib/form';
import { useT } from '@/lib/i18n';
import type { Dict } from '@/lib/i18n/en';
import { cn } from '@/lib/utils';
import { CATEGORY_FIELDS, parseTags, toEntryData, type FieldConfig, type FormValues } from '@/lib/vocabulary';

export interface EntryFormSubmit {
  category: CategorySlug;
  term: string;
  data: Record<string, unknown>;
  tags: string[];
  /** Values the AI proposed for fields filled with AI Assist (D-053). */
  aiValues?: Record<string, unknown>;
}

interface Props {
  mode: 'create' | 'edit';
  initial?: { category: CategorySlug; term: string; values: FormValues; tags: string[] };
  defaultCategory?: CategorySlug;
  /** Throws ApiError on failure; the form shows it. */
  onSubmit(input: EntryFormSubmit, opts: { addAnother: boolean }): Promise<void>;
  cancelHref: string;
  /** The entry being edited, left out of the duplicate check. */
  entryId?: string;
}

/**
 * Quick Add / edit form. Category decides the fields (from the shared schema);
 * the essentials show first and the rest sit under "More details".
 */
export function EntryForm({ mode, initial, defaultCategory = 'expressions', onSubmit, cancelHref, entryId }: Props) {
  const t = useT();
  const { api } = useAuth();
  const [drafted, setDrafted] = useState<string | null>(null);
  const [category, setCategory] = useState<CategorySlug>(initial?.category ?? defaultCategory);
  const [expanded, setExpanded] = useState(() => mode === 'edit' && hasSecondary(initial?.category ?? defaultCategory, initial?.values ?? {}));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ message: string; existingId?: string; upgrade?: boolean } | null>(null);
  const [busy, setBusy] = useState<false | 'save' | 'another' | 'draft'>(false);
  const formRef = useRef<HTMLFormElement>(null);
  const termRef = useRef<HTMLInputElement>(null);
  const fields = CATEGORY_FIELDS[category];

  async function submit(e: FormEvent<HTMLFormElement>, addAnother = false) {
    e.preventDefault();
    const form = formRef.current!;
    const fd = new FormData(form);
    const values: FormValues = {};
    for (const f of fields) values[f.name] = String(fd.get(`data.${f.name}`) ?? '');
    const term = String(fd.get('term') ?? '').trim();
    const proposed: FormValues = {};
    for (const f of fields) {
      const v = form.querySelector<HTMLElement>(`[name="data.${f.name}"]`)?.dataset.aiValue;
      if (v !== undefined) proposed[f.name] = v;
    }
    const aiValues = toEntryData(category, proposed);
    const input: EntryFormSubmit = { category, term, data: toEntryData(category, values), tags: parseTags(String(fd.get('tags') ?? '')), ...(Object.keys(aiValues).length ? { aiValues } : {}) };

    setFormError(null);
    const v = validate(createEntrySchema, input, t);
    if (!v.data) {
      setErrors(v.errors);
      if (Object.keys(v.errors).some((k) => isSecondary(category, k))) setExpanded(true);
      focusFirstError(form);
      return;
    }
    setErrors({});
    setBusy(addAnother ? 'another' : 'save');
    try {
      await onSubmit(input, { addAnother });
      if (addAnother) {
        form.reset();
        termRef.current?.focus();
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_ENTRY') {
        const existingId = (err.details as { existingId?: string } | undefined)?.existingId;
        setFormError({ message: t.form.duplicate, existingId });
      } else if (err instanceof ApiError && err.code === 'PLAN_LIMIT') {
        setFormError({ message: errorMessage(err, t), upgrade: true });
      } else {
        setErrors(err instanceof ApiError ? err.fieldErrors(t) : {});
        setFormError({ message: errorMessage(err, t) });
      }
    } finally {
      setBusy(false);
    }
  }

  /** Quick Add "save for later" (D-052): only the term is needed; the rest is finished in the inbox. */
  async function saveDraft() {
    const form = formRef.current!;
    const fd = new FormData(form);
    const term = String(fd.get('term') ?? '').trim();
    setFormError(null);
    setDrafted(null);
    if (!term) {
      setErrors({ term: t.errors.field.required });
      termRef.current?.focus();
      return;
    }
    const values: FormValues = {};
    for (const f of fields) values[f.name] = String(fd.get(`data.${f.name}`) ?? '');
    setErrors({});
    setBusy('draft');
    try {
      await api.request('/inbox', { method: 'POST', body: { term, category, data: toEntryData(category, values) } });
      form.reset();
      setDrafted(term);
      termRef.current?.focus();
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors(t) : {});
      setFormError({ message: errorMessage(err, t) });
    } finally {
      setBusy(false);
    }
  }

  const primary = fields.filter((f) => f.primary);
  const secondary = fields.filter((f) => !f.primary);

  return (
    <form ref={formRef} onSubmit={(e) => submit(e)} noValidate className="space-y-6">
      {drafted && (
        <Alert tone="success">
          {t.form.savedForLater(drafted)}{' '}
          <Link href="/inbox" className="font-medium underline">
            {t.nav.learningInbox}
          </Link>
        </Alert>
      )}
      {formError && (
        <Alert tone="error">
          {formError.message}{' '}
          {formError.existingId && (
            <Link href={`/notebook/${formError.existingId}`} className="font-medium underline">
              {t.form.openExisting}
            </Link>
          )}
          {formError.upgrade && (
            <Link href="/pricing" className="font-medium underline">
              {t.billing.seePlans}
            </Link>
          )}
        </Alert>
      )}

      {mode === 'create' ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.form.category}</legend>
          <div role="radiogroup" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {CATEGORY_SLUGS.map((slug) => (
              <label
                key={slug}
                className={cn(
                  'flex cursor-pointer items-center justify-center text-center rounded-xl border bg-surface px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/15',
                  category === slug && 'border-accent bg-accent-soft text-accent-soft-foreground hover:text-accent-soft-foreground',
                )}
              >
                <input type="radio" name="category" value={slug} checked={category === slug} onChange={() => { setCategory(slug); setErrors({}); }} className="sr-only" />
                {t.categories[slug].name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <Field
        ref={termRef}
        key={`term-${category}`}
        label={t.categories[category].term}
        name="term"
        dir="ltr"
        autoComplete="off"
        autoFocus={mode === 'create'}
        maxLength={TERM_MAX[category]}
        defaultValue={initial?.term}
        error={errors.term}
        placeholder={t.form.placeholders[category]}
      />

      <DuplicateHint key={`dup-${category}`} formRef={formRef} category={category} excludeId={entryId} initialTerm={initial?.term} />

      <AiAssist key={`ai-${category}`} formRef={formRef} category={category} onExpand={() => setExpanded(true)} />

      <div key={`primary-${category}`} className="space-y-4">
        {primary.map((f) => (
          <DataField key={f.name} f={f} t={t} initial={initial?.values[f.name]} error={errors[`data.${f.name}`]} />
        ))}
      </div>

      <div className="rounded-2xl border bg-surface-2/50">
        <button type="button" aria-expanded={expanded} aria-controls="more-details" onClick={() => setExpanded((x) => !x)} className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium">
          {t.form.moreDetails}
          <ChevronDown className={cn('size-4 transition-transform', expanded && 'rotate-180')} aria-hidden />
        </button>
        <div id="more-details" hidden={!expanded} key={`secondary-${category}`} className="space-y-4 border-t px-4 pb-4 pt-4">
          {secondary.map((f) => (
            <DataField key={f.name} f={f} t={t} initial={initial?.values[f.name]} error={errors[`data.${f.name}`]} />
          ))}
        </div>
      </div>

      <Field label={t.form.tags} name="tags" dir="auto" autoComplete="off" defaultValue={initial?.tags.join(', ')} hint={t.form.tagsHint} error={errors.tags ?? Object.entries(errors).find(([k]) => k.startsWith('tags.'))?.[1]} />

      <div className="flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:justify-end">
        <Button asChild variant="ghost">
          <Link href={cancelHref}>{t.common.cancel}</Link>
        </Button>
        {mode === 'create' && (
          <Button type="button" variant="ghost" loading={busy === 'draft'} disabled={busy !== false} onClick={saveDraft}>
            {t.form.saveForLater}
          </Button>
        )}
        {mode === 'create' && (
          <Button
            type="button"
            variant="secondary"
            loading={busy === 'another'}
            disabled={busy !== false}
            onClick={() => formRef.current && submit({ preventDefault() {} } as FormEvent<HTMLFormElement>, true)}
          >
            {t.form.saveAndAddAnother}
          </Button>
        )}
        <Button type="submit" loading={busy === 'save'} disabled={busy !== false}>
          {mode === 'create' ? t.form.saveToNotebook : t.form.saveChanges}
        </Button>
      </div>
    </form>
  );
}

function DataField({ f, t, initial, error }: { f: FieldConfig; t: Dict; initial?: string; error?: string }) {
  const common = {
    name: `data.${f.name}`,
    label: t.fields[f.name] ?? f.name,
    defaultValue: initial,
    error,
    placeholder: f.placeholder ? t.form.placeholders[f.placeholder] : undefined,
    // Persian fields read right-to-left; English content stays left-to-right even in the Persian UI.
    ...(f.fa ? { dir: 'rtl' as const, lang: 'fa' } : { dir: 'ltr' as const, lang: 'en' }),
  };
  if (f.kind === 'select') return <SelectField {...common} dir={undefined} lang={undefined} placeholder={t.common.notSet} options={(f.options ?? []).map((v) => ({ value: v, label: t.options[v] ?? v }))} />;
  if (f.kind === 'textarea') return <TextareaField {...common} rows={2} />;
  if (f.kind === 'list') return <TextareaField {...common} rows={2} hint={t.common.onePerLine} />;
  return <Field {...common} autoComplete="off" />;
}

function isSecondary(category: CategorySlug, errorKey: string): boolean {
  const name = errorKey.replace(/^data\./, '').split('.')[0];
  return CATEGORY_FIELDS[category].some((f) => f.name === name && !f.primary);
}

function hasSecondary(category: CategorySlug, values: FormValues): boolean {
  return CATEGORY_FIELDS[category].some((f) => !f.primary && values[f.name]?.trim());
}

function focusFirstError(form: HTMLFormElement) {
  requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}
