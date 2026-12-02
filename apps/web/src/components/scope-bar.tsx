'use client';

import { FolderTree } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { REVIEW_FOCUSES } from '@vocab/shared';
import { useAuth } from '@/lib/auth';
import type { Collection } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';
import { isWhole, scopeHref, type UrlScope } from '@/lib/scope';
import { cn } from '@/lib/utils';

/** Shows what a review or practice set draws from, with focus filters and a way back to everything (D-050). */
export function ScopeBar({ scope, path, focus = false }: { scope: UrlScope; path: string; focus?: boolean }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const [names, setNames] = useState<Collection[]>([]);
  useEffect(() => {
    if (scope.collectionIds.length === 0) return;
    api.request<Collection[]>('/collections?archived=include').then((l) => setNames(l.filter((c) => scope.collectionIds.includes(c.id))), () => undefined);
  }, [api, scope.collectionIds]);

  if (!focus && isWhole(scope)) return null;
  return (
    <div className="mb-5 space-y-3" data-testid="scope-bar">
      {(scope.collectionIds.length > 0 || scope.category.length > 0) && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t.scope.from}</span>
          {names.map((c) => (
            <Link key={c.id} href={`/collections/${c.id}`} className="inline-flex items-center gap-1.5 rounded-full border bg-surface px-3 py-1 font-medium hover:border-accent">
              <span aria-hidden>{c.icon ?? <FolderTree className="size-3.5" />}</span>
              <span dir="auto">{c.name}</span>
            </Link>
          ))}
          {scope.category.map((k) => (
            <span key={k} className="rounded-full border bg-surface px-3 py-1 font-medium">
              {t.categories[k].name}
            </span>
          ))}
          <Link href={path} className="text-accent-soft-foreground underline-offset-4 hover:underline">
            {t.scope.everything}
          </Link>
        </p>
      )}
      {focus && (
        <nav aria-label={t.scope.focus} className="flex flex-wrap gap-1.5">
          {REVIEW_FOCUSES.map((f) => {
            const on = scope.focus === f;
            return (
              <Link
                key={f}
                href={scopeHref(path, { ...scope, focus: f })}
                aria-current={on ? 'page' : undefined}
                className={cn('rounded-full border px-3 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground', on && 'border-accent bg-accent-soft text-accent-soft-foreground')}
              >
                {t.scope[f]}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
