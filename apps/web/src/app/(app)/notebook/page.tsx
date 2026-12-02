'use client';

import { CATEGORY_SLUGS, ENTRY_STATUSES, type EntrySort } from '@vocab/shared';
import { BookOpen, Plus, Search, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CategoryBadge, StatusBadge } from '@/components/entry-badges';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {

  SORTS,
  dueLabel,
  entrySummary,
  filtersFromParams,
  filtersToParams,
  hasActiveFilters,
  localToday,
  type Entry,
  type EntryPage,
  type NotebookFilters,
  type TagCount,
} from '@/lib/vocabulary';

const PAGE_SIZE = 20;

function Notebook() {
  const { api } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filters = useMemo(() => filtersFromParams(new URLSearchParams(params.toString())), [params]);
  const queryKey = filtersToParams(filters).toString();

  const [items, setItems] = useState<Entry[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [search, setSearch] = useState(filters.q);
  const reqId = useRef(0);
  const today = useMemo(localToday, []);

  const setFilters = useCallback(
    (patch: Partial<NotebookFilters>) => {
      const qs = filtersToParams({ ...filters, ...patch }).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [filters, pathname, router],
  );

  // Debounced search → URL.
  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => setFilters({ q: search }), 300);
    return () => clearTimeout(t);
  }, [search, filters.q, setFilters]);

  const fetchPage = useCallback(
    (after: string | null) => {
      const p = new URLSearchParams(queryKey);
      p.set('limit', String(PAGE_SIZE));
      if (after) p.set('cursor', after);
      return api.request<EntryPage>(`/vocabulary?${p.toString()}`);
    },
    [api, queryKey],
  );

  const load = useCallback(() => {
    const id = ++reqId.current;
    setItems(null);
    setError(null);
    fetchPage(null).then(
      (page) => {
        if (id !== reqId.current) return;
        setItems(page.items);
        setCursor(page.nextCursor);
      },
      (e: unknown) => id === reqId.current && setError(errorMessage(e, t)),
    );
  }, [fetchPage, t]);
  useEffect(load, [load]);

  useEffect(() => {
    api.request<TagCount[]>('/tags').then(setTags, () => setTags([]));
  }, [api]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    const id = reqId.current;
    setLoadingMore(true);
    try {
      const page = await fetchPage(cursor);
      if (id !== reqId.current) return;
      setItems((xs) => [...(xs ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, fetchPage, t]);

  // Infinite scroll, with the button as the accessible fallback.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor) return;
    const io = new IntersectionObserver((es) => es[0]?.isIntersecting && void loadMore(), { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, loadMore]);

  const filtered = hasActiveFilters(filters);

  return (
    <>
      <PageHeader
        title={t.notebook.title}
        description={t.notebook.subtitle}
        actions={
          <Button asChild className="hidden sm:inline-flex">
            <Link href="/notebook/new">
              <Plus aria-hidden /> {t.common.quickAdd}
            </Link>
          </Button>
        }
      />

      <div className="mb-5 space-y-3">
        <div role="tablist" aria-label={t.notebook.collection} className="inline-flex rounded-xl border bg-surface-2 p-0.5">
          {(['all', 'active', 'archive'] as const).map((c) => (
            <button
              key={c}
              role="tab"
              aria-selected={filters.collection === c}
              onClick={() => setFilters({ collection: c })}
              className={cn('rounded-[10px] px-4 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground', filters.collection === c && 'bg-surface text-foreground shadow-sm')}
            >
              {t.notebook[c]}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.notebook.searchPlaceholder}
              aria-label={t.notebook.searchLabel}
              dir="auto"
              className="h-11 w-full rounded-xl border bg-surface ps-10 pe-3.5 text-[15px] shadow-xs placeholder:text-muted-foreground/70 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
            />
          </div>
          {/* Two columns on phones so labels like "All categories" are never cut off; one row from sm. */}
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <FilterSelect label={t.notebook.category} value={filters.category} onChange={(v) => setFilters({ category: v as NotebookFilters['category'] })} options={CATEGORY_SLUGS.map((c) => ({ value: c, label: t.categories[c].name }))} all={t.notebook.allCategories} />
            <FilterSelect label={t.notebook.statusLabel} value={filters.status} onChange={(v) => setFilters({ status: v as NotebookFilters['status'] })} options={ENTRY_STATUSES.map((s) => ({ value: s, label: t.status[s] }))} all={t.notebook.anyStatus} />
            <FilterSelect label={t.notebook.sortLabel} value={filters.sort} onChange={(v) => setFilters({ sort: (v || 'created_desc') as EntrySort })} options={SORTS.map((value) => ({ value, label: t.sort[value] }))} className="col-span-2 sm:col-span-1" />
          </div>
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.notebook.filterByTag}>
            {tags.slice(0, 24).map((t) => {
              const on = filters.tag === t.name;
              return (
                <button
                  key={t.name}
                  aria-pressed={on}
                  onClick={() => setFilters({ tag: on ? '' : t.name })}
                  className={cn('rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground', on && 'border-accent bg-accent-soft text-accent-soft-foreground')}
                >
                  #{t.name} <span className="opacity-60">{t.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error ? (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={load}>
            {t.common.tryAgain}
          </Button>
        </div>
      ) : items === null ? (
        <ul className="space-y-2" aria-busy aria-label={t.notebook.loadingEntries}>
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i}>
              <Card className="space-y-2 p-4">
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
              </Card>
            </li>
          ))}
        </ul>
      ) : items.length === 0 ? (
        <EmptyState filtered={filtered} onClear={() => { setSearch(''); router.replace(pathname); }} />
      ) : (
        <>
          <ul className="space-y-2" aria-label={t.notebook.entries}>
            {items.map((e) => (
              <li key={e.id}>
                <EntryRow entry={e} today={today} />
              </li>
            ))}
          </ul>
          <div ref={sentinel} className="mt-4 flex justify-center">
            {cursor && (
              <Button variant="secondary" onClick={loadMore} loading={loadingMore}>
                {t.notebook.loadMore}
              </Button>
            )}
          </div>
        </>
      )}
    </>
  );
}

/** Monogram tint per category, so the list scans by type at a glance. */
const MONOGRAM: Record<Entry['category'], string> = {
  expressions: 'bg-accent-soft text-accent-soft-foreground',
  phrasal_verbs: 'bg-success-soft text-success',
  common_mistakes: 'bg-warning-soft text-warning',
};

function EntryRow({ entry, today }: { entry: Entry; today: string }) {
  const { t, fmt, dir } = useI18n();
  /** Mixed-direction text aligns with the page, whatever its own direction. */
  const align = dir === 'rtl' ? 'text-right' : 'text-left';
  const summary = entrySummary(entry);
  const r = entry.nextReview;
  return (
    <Link href={`/notebook/${entry.id}`} className="block rounded-(--radius-card) focus-visible:outline-offset-4">
      <Card className="flex items-start gap-3.5 p-4 transition-[border-color,transform,box-shadow] duration-150 hover:border-accent/40 hover:shadow-lg active:scale-[0.99]">
        <span aria-hidden dir="ltr" className={cn('grid size-11 shrink-0 place-items-center rounded-2xl text-lg font-bold uppercase', MONOGRAM[entry.category])}>
          {entry.term.trim().charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <p dir="ltr" className={cn('truncate text-[16px] font-semibold', align)}>
            {entry.term}
          </p>
          {summary && (
            <p dir={summary.fa ? 'rtl' : 'auto'} lang={summary.fa ? 'fa' : undefined} className={cn('mt-0.5 truncate text-sm text-muted-foreground', align)}>
              {summary.text}
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={entry.category} />
            <StatusBadge status={entry.status} />
            {entry.tags.slice(0, 3).map((t) => (
              <span key={t} className="text-xs text-muted-foreground">
                #{t}
              </span>
            ))}
          </div>
        </div>
        {r && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', r.isOverdue ? 'bg-warning-soft text-warning' : r.isDue ? 'bg-accent-soft text-accent-soft-foreground' : 'text-muted-foreground')}>{dueLabel(r, today, t, fmt)}</span>}
      </Card>
    </Link>
  );
}

function FilterSelect({ label, value, onChange, options, all, className }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all?: string; className?: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn('h-11 min-w-0 rounded-xl border bg-surface px-3 text-sm shadow-xs focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15', className)}
    >
      {all !== undefined && <option value="">{all}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function EmptyState({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  const { t } = useI18n();
  return (
    <Card className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
        {filtered ? <Search className="size-6" aria-hidden /> : <BookOpen className="size-6" aria-hidden />}
      </span>
      <h2 className="mt-4 text-lg font-semibold">{filtered ? t.notebook.noMatches : t.notebook.emptyTitle}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        {filtered ? t.notebook.noMatchesBody : t.notebook.emptyBody}
      </p>
      {filtered ? (
        <Button variant="secondary" className="mt-6" onClick={onClear}>
          <X aria-hidden /> {t.notebook.clearFilters}
        </Button>
      ) : (
        <Button asChild className="mt-6">
          <Link href="/notebook/new">
            <Plus aria-hidden /> {t.notebook.addFirst}
          </Link>
        </Button>
      )}
    </Card>
  );
}

export default function NotebookPage() {
  return (
    <Suspense>
      <Notebook />
    </Suspense>
  );
}

