'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EntryForm } from '@/components/entry-form';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { fromEntryData, type Entry } from '@/lib/vocabulary';

export default function EditEntryPage() {
  const { id } = useParams<{ id: string }>();
  const { api } = useAuth();
  const t = useT();
  const router = useRouter();
  const [entry, setEntry] = useState<Entry | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.request<Entry>(`/vocabulary/${id}`).then(setEntry, (e: unknown) => setError(errorMessage(e, t)));
  }, [api, id, t]);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/notebook/${id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /> {t.entry.backToEntry}
      </Link>
      <PageHeader title={t.entry.editTitle} description={entry ? t.entry.editSubtitle(t.categories[entry.category].name) : undefined} />
      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !entry ? (
        <Card className="space-y-4 p-6" aria-busy>
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-24 w-full" />
        </Card>
      ) : (
        <Card className="p-5 sm:p-7">
          <EntryForm
            mode="edit"
            entryId={id}
            initial={{ category: entry.category, term: entry.term, values: fromEntryData(entry.category, entry.data), tags: entry.tags }}
            cancelHref={`/notebook/${id}`}
            onSubmit={async ({ term, data, tags, aiValues }) => {
              await api.request<Entry>(`/vocabulary/${id}`, { method: 'PATCH', body: { term, data, tags, ...(aiValues ? { aiValues } : {}) } });
              router.push(`/notebook/${id}`);
            }}
          />
        </Card>
      )}
    </div>
  );
}
