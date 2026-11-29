'use client';

import { CATEGORIES, ENTRY_STATUSES, type EntrySort } from '@vocab/shared';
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
import { cn } from '@/lib/utils';
import {

  SORT_LABELS,
  STATUS_META,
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
      (e: unknown) => id === reqId.current && setError(errorMessage(e)),
    );
  }, [fetchPage]);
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
      setError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, fetchPage]);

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
        title="My Notebook"
        description="Everything you’re learning, in one place."
        actions={
          <Button asChild className="hidden sm:inline-flex">
            <Link href="/notebook/new">
              <Plus aria-hidden /> Quick Add
            </Link>
          </Button>
        }
      />

      <div className="mb-5 space-y-3">
        <div role="tablist" aria-label="Collection" className="inline-flex rounded-xl border bg-surface-2 p-0.5">
          {(['all', 'active', 'archive'] as const).map((c) => (
            <button
              key={c}
              role="tab"
              aria-selected={filters.collection === c}
              onClick={() => setFilters({ collection: c })}
              className={cn('rounded-[10px] px-4 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground', filters.collection === c && 'bg-surface text-foreground shadow-sm')}
            >
              {c === 'all' ? 'All' : c === 'active' ? 'Active' : 'Archive'}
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
              placeholder="Search terms, meanings, examples…"
              aria-label="Search notebook"
              dir="auto"
              className="h-11 w-full rounded-xl border bg-surface ps-10 pe-3.5 text-[15px] shadow-xs placeholder:text-muted-foreground/70 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
            />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:flex">
            <FilterSelect label="Category" value={filters.category} onChange={(v) => setFilters({ category: v as NotebookFilters['category'] })} options={CATEGORIES.map((c) => ({ value: c.slug, label: c.name }))} all="All categories" />
            <FilterSelect label="Status" value={filters.status} onChange={(v) => setFilters({ status: v as NotebookFilters['status'] })} options={ENTRY_STATUSES.map((s) => ({ value: s, label: STATUS_META[s].label }))} all="Any status" />
            <FilterSelect label="Sort" value={filters.sort} onChange={(v) => setFilters({ sort: (v || 'created_desc') as EntrySort })} options={Object.entries(SORT_LABELS).map(([value, label]) => ({ value, label }))} />
          </div>
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Filter by tag">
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
            Try again
          </Button>
        </div>
      ) : items === null ? (
        <ul className="space-y-2" aria-busy aria-label="Loading entries">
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
          <ul className="space-y-2" aria-label="Entries">
            {items.map((e) => (
              <li key={e.id}>
                <EntryRow entry={e} today={today} />
              </li>
            ))}
          </ul>
          <div ref={sentinel} className="mt-4 flex justify-center">
            {cursor && (
              <Button variant="secondary" onClick={loadMore} loading={loadingMore}>
                Load more
              </Button>
            )}
          </div>
        </>
      )}
    </>
  );
}

function EntryRow({ entry, today }: { entry: Entry; today: string }) {
  const summary = entrySummary(entry);
  const r = entry.nextReview;
  return (
    <Link href={`/notebook/${entry.id}`} className="block rounded-(--radius-card) focus-visible:outline-offset-4">
      <Card className="flex items-start gap-4 p-4 transition-[border-color,transform] duration-150 hover:border-accent/40 active:scale-[0.995]">
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-[16px] font-semibold">
            {entry.term}
          </p>
          {summary && (
            <p dir={summary.fa ? 'rtl' : 'auto'} lang={summary.fa ? 'fa' : undefined} className={cn('mt-0.5 truncate text-sm text-muted-foreground', summary.fa && 'text-left')}>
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
        {r && <span className={cn('shrink-0 pt-0.5 text-xs font-medium', r.isOverdue ? 'text-warning' : r.isDue ? 'text-accent' : 'text-muted-foreground')}>{dueLabel(r, today)}</span>}
      </Card>
    </Link>
  );
}

function FilterSelect({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all?: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-11 min-w-0 rounded-xl border bg-surface px-3 text-sm shadow-xs focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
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
  return (
    <Card className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
        {filtered ? <Search className="size-6" aria-hidden /> : <BookOpen className="size-6" aria-hidden />}
      </span>
      <h2 className="mt-4 text-lg font-semibold">{filtered ? 'No matches' : 'Your notebook is empty'}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        {filtered ? 'Nothing matches these filters. Try a different search or clear the filters.' : 'Add your first expression, phrasal verb or common mistake. Its review schedule starts automatically.'}
      </p>
      {filtered ? (
        <Button variant="secondary" className="mt-6" onClick={onClear}>
          <X aria-hidden /> Clear filters
        </Button>
      ) : (
        <Button asChild className="mt-6">
          <Link href="/notebook/new">
            <Plus aria-hidden /> Add your first entry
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

