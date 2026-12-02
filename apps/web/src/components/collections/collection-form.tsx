'use client';

import { createCollectionSchema } from '@vocab/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { buildTree, flattenTree, subtreeIds, type Collection } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';

/** Create a collection (optionally inside a parent) or edit one, including moving it. */
export function CollectionFormDialog({
  open,
  onClose,
  onSaved,
  all,
  editing,
  defaultParentId,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (c: Collection) => void;
  all: readonly Collection[];
  editing?: Collection | null;
  defaultParentId?: string | null;
}) {
  const { api } = useAuth();
  const { t } = useI18n();
  const c = t.collections;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();

  const parents = useMemo(() => {
    const blocked = editing ? subtreeIds(all, editing.id) : new Set<string>();
    return flattenTree(buildTree(all.filter((x) => !blocked.has(x.id))));
  }, [all, editing]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get('name') ?? '').trim();
    const icon = String(f.get('icon') ?? '').trim();
    const description = String(f.get('description') ?? '').trim();
    const parentId = String(f.get('parentId') ?? '') || null;
    const body = { name, icon: icon || undefined, description: description || undefined, parentId };
    if (!createCollectionSchema.safeParse(body).success) {
      setNameError(name ? t.errors.field.invalid : t.errors.field.required);
      return;
    }
    setNameError(undefined);
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await api.request<Collection>(`/collections/${editing.id}`, { method: 'PATCH', body: { name, icon: icon || null, description: description || null, parentId } })
        : await api.request<Collection>('/collections', { method: 'POST', body });
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'COLLECTION_NAME_TAKEN') setNameError(err.message);
      else setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} busy={busy} title={editing ? c.edit : defaultParentId ? c.newSub : c.new}>
      <form onSubmit={submit} noValidate className="space-y-4" key={editing?.id ?? `new-${defaultParentId ?? ''}-${String(open)}`}>
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={c.name} name="name" required maxLength={80} defaultValue={editing?.name ?? ''} placeholder={c.namePlaceholder} error={nameError} autoFocus dir="auto" />
        <Field label={c.icon} name="icon" maxLength={8} defaultValue={editing?.icon ?? ''} hint={c.iconHint} className="w-28" />
        <TextareaField label={c.description} name="description" maxLength={500} defaultValue={editing?.description ?? ''} rows={2} dir="auto" />
        <SelectField
          label={c.parent}
          name="parentId"
          defaultValue={editing ? (editing.parentId ?? '') : (defaultParentId ?? '')}
          placeholder={c.topLevel}
          options={parents.map(({ node, trail }) => ({ value: node.id, label: trail.join(' › ') }))}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {c.cancel}
          </Button>
          <Button type="submit" loading={busy}>
            {editing ? c.save : c.create}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
