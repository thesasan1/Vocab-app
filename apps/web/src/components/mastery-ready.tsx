'use client';

import { Award, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import type { EntryPage } from '@/lib/vocabulary';

/** Entries that finished their active cycle and await a mastery check. Renders nothing when there are none. */
export function MasteryReady({ afterReview, className }: { afterReview?: boolean; className?: string }) {
  const { api } = useAuth();
  const t = useT();
  const title = afterReview ? t.mastery.readyAfterReview : t.mastery.readyTitle;
  const [page, setPage] = useState<EntryPage | null>(null);
  useEffect(() => {
    api.request<EntryPage>('/vocabulary?status=mastered&sort=updated_desc&limit=5').then(setPage, () => setPage(null));
  }, [api]);
  if (!page || page.items.length === 0) return null;
  return (
    <Card className={className}>
      <div className="flex items-center gap-2 px-5 pt-5 text-sm font-medium text-muted-foreground">
        <Award className="size-4 text-success" aria-hidden /> {title}
      </div>
      <ul className="mt-2 divide-y">
        {page.items.map((e) => (
          <li key={e.id}>
            <Link href={`/notebook/${e.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-[15px] font-medium hover:bg-surface-2">
              <bdi className="truncate">{e.term}</bdi>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {page.nextCursor && (
        <Link href="/notebook?status=mastered" className="block border-t px-5 py-3 text-sm font-medium text-accent hover:underline">
          {t.common.seeAll}
        </Link>
      )}
    </Card>
  );
}
