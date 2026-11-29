'use client';

import { CATEGORY_SLUGS, type CategorySlug } from '@vocab/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EntryForm } from '@/components/entry-form';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import type { Entry } from '@/lib/vocabulary';

const LAST_CATEGORY = 'vocab.lastCategory';

export default function QuickAddPage() {
  const { api } = useAuth();
  const t = useT();
  const router = useRouter();
  const [defaultCategory, setDefaultCategory] = useState<CategorySlug | null>(null);
  const [saved, setSaved] = useState<{ id: string; term: string } | null>(null);

  // Preference order: the account's default category, then the last one used on this device.
  useEffect(() => {
    const valid = (v: unknown): v is CategorySlug => CATEGORY_SLUGS.includes(v as CategorySlug);
    const stored = localStorage.getItem(LAST_CATEGORY);
    const last: CategorySlug = valid(stored) ? stored : 'expressions';
    api
      .request<{ defaultCategory: string | null }>('/me/settings')
      .then((s) => setDefaultCategory(valid(s.defaultCategory) ? s.defaultCategory : last))
      .catch(() => setDefaultCategory(last));
  }, [api]);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.form.quickAddTitle} description={t.form.quickAddSubtitle} />
      {saved && (
        <Alert tone="success" className="mb-4">
          {t.form.savedAnother(saved.term)}
        </Alert>
      )}
      <Card className="p-5 sm:p-7">
        {defaultCategory === null ? (
          <div className="space-y-4" aria-busy>
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <EntryForm
            mode="create"
            defaultCategory={defaultCategory}
            cancelHref="/notebook"
            onSubmit={async (input, { addAnother }) => {
              const entry = await api.request<Entry>('/vocabulary', { method: 'POST', body: input });
              localStorage.setItem(LAST_CATEGORY, input.category);
              if (addAnother) setSaved({ id: entry.id, term: entry.term });
              else router.push(`/notebook/${entry.id}?created=1`);
            }}
          />
        )}
      </Card>
    </div>
  );
}
