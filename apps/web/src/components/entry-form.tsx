'use client';

import { CATEGORIES, TERM_MAX, createEntrySchema, type CategorySlug } from '@vocab/shared';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { ApiError, errorMessage } from '@/lib/api';
import { validate } from '@/lib/form';
import { cn } from '@/lib/utils';
import { CATEGORY_FIELDS, parseTags, termLabel, toEntryData, type FieldConfig, type FormValues } from '@/lib/vocabulary';

export interface EntryFormSubmit {
  category: CategorySlug;
  term: string;
  data: Record<string, unknown>;
  tags: string[];
}

interface Props {
  mode: 'create' | 'edit';
  initial?: { category: CategorySlug; term: string; values: FormValues; tags: string[] };
  defaultCategory?: CategorySlug;
  /** Throws ApiError on failure; the form shows it. */
  onSubmit(input: EntryFormSubmit, opts: { addAnother: boolean }): Promise<void>;
  cancelHref: string;
}

/**
 * Quick Add / edit form. Category decides the fields (from the shared schema);
 * the essentials show first and the rest sit under "More details".
 */
export function EntryForm({ mode, initial, defaultCategory = 'expressions', onSubmit, cancelHref }: Props) {
  const [category, setCategory] = useState<CategorySlug>(initial?.category ?? defaultCategory);
  const [expanded, setExpanded] = useState(() => mode === 'edit' && hasSecondary(initial?.category ?? defaultCategory, initial?.values ?? {}));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ message: string; existingId?: string } | null>(null);
  const [busy, setBusy] = useState<false | 'save' | 'another'>(false);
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
    const input: EntryFormSubmit = { category, term, data: toEntryData(category, values), tags: parseTags(String(fd.get('tags') ?? '')) };

    setFormError(null);
    const v = validate(createEntrySchema, input);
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
        setFormError({ message: 'This is already in your notebook.', existingId });
      } else {
        setErrors(err instanceof ApiError ? err.fieldErrors() : {});
        setFormError({ message: errorMessage(err) });
      }
    } finally {
      setBusy(false);
    }
  }

  const primary = fields.filter((f) => f.primary);
  const secondary = fields.filter((f) => !f.primary);

  return (
    <form ref={formRef} onSubmit={(e) => submit(e)} noValidate className="space-y-6">
      {formError && (
        <Alert tone="error">
          {formError.message}{' '}
          {formError.existingId && (
            <Link href={`/notebook/${formError.existingId}`} className="font-medium underline">
              Open the existing entry
            </Link>
          )}
        </Alert>
      )}

      {mode === 'create' ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Category</legend>
          <div role="radiogroup" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {CATEGORIES.map((c) => (
              <label
                key={c.slug}
                className={cn(
                  'flex cursor-pointer items-center justify-center text-center rounded-xl border bg-surface px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/15',
                  category === c.slug && 'border-accent bg-accent-soft text-accent-soft-foreground hover:text-accent-soft-foreground',
                )}
              >
                <input type="radio" name="category" value={c.slug} checked={category === c.slug} onChange={() => { setCategory(c.slug); setErrors({}); }} className="sr-only" />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <Field
        ref={termRef}
        key={`term-${category}`}
        label={termLabel(category)}
        name="term"
        dir="auto"
        autoComplete="off"
        autoFocus={mode === 'create'}
        maxLength={TERM_MAX[category]}
        defaultValue={initial?.term}
        error={errors.term}
        placeholder={category === 'common_mistakes' ? 'e.g. I am boring in this class.' : category === 'phrasal_verbs' ? 'e.g. put off' : 'e.g. a piece of cake'}
      />

      <div key={`primary-${category}`} className="space-y-4">
        {primary.map((f) => (
          <DataField key={f.name} f={f} initial={initial?.values[f.name]} error={errors[`data.${f.name}`]} />
        ))}
      </div>

      <div className="rounded-2xl border bg-surface-2/50">
        <button type="button" aria-expanded={expanded} aria-controls="more-details" onClick={() => setExpanded((x) => !x)} className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium">
          More details
          <ChevronDown className={cn('size-4 transition-transform', expanded && 'rotate-180')} aria-hidden />
        </button>
        <div id="more-details" hidden={!expanded} key={`secondary-${category}`} className="space-y-4 border-t px-4 pb-4 pt-4">
          {secondary.map((f) => (
            <DataField key={f.name} f={f} initial={initial?.values[f.name]} error={errors[`data.${f.name}`]} />
          ))}
        </div>
      </div>

      <Field label="Tags" name="tags" autoComplete="off" defaultValue={initial?.tags.join(', ')} hint="Separate with commas, e.g. work, travel" error={errors.tags ?? Object.entries(errors).find(([k]) => k.startsWith('tags.'))?.[1]} />

      <div className="flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:justify-end">
        <Button asChild variant="ghost">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        {mode === 'create' && (
          <Button
            type="button"
            variant="secondary"
            loading={busy === 'another'}
            disabled={busy !== false}
            onClick={() => formRef.current && submit({ preventDefault() {} } as FormEvent<HTMLFormElement>, true)}
          >
            Save and add another
          </Button>
        )}
        <Button type="submit" loading={busy === 'save'} disabled={busy !== false}>
          {mode === 'create' ? 'Save to notebook' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}

function DataField({ f, initial, error }: { f: FieldConfig; initial?: string; error?: string }) {
  const common = {
    name: `data.${f.name}`,
    label: f.label,
    defaultValue: initial,
    error,
    placeholder: f.placeholder,
    ...(f.fa ? { dir: 'rtl' as const, lang: 'fa' } : { dir: 'auto' as const }),
  };
  if (f.kind === 'select') return <SelectField {...common} options={f.options ?? []} />;
  if (f.kind === 'textarea') return <TextareaField {...common} rows={2} />;
  if (f.kind === 'list') return <TextareaField {...common} rows={2} hint="One per line" />;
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
