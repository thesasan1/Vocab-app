import { CATEGORY_SLUGS, REVIEW_FOCUSES, type CategorySlug, type ReviewFocus } from '@vocab/shared';

/** A review or practice scope as the URL carries it: ?collection=a,b&nested=false&category=…&focus=… (D-050). */
export interface UrlScope {
  collectionIds: string[];
  nested: boolean;
  category: CategorySlug[];
  focus: ReviewFocus;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function scopeFromParams(p: URLSearchParams): UrlScope {
  const list = (k: string) => (p.get(k) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const focus = p.get('focus') as ReviewFocus | null;
  return {
    collectionIds: list('collection').filter((x) => UUID.test(x)).slice(0, 20),
    nested: p.get('nested') !== 'false',
    category: list('category').filter((c): c is CategorySlug => CATEGORY_SLUGS.includes(c as CategorySlug)),
    focus: focus && REVIEW_FOCUSES.includes(focus) ? focus : 'all',
  };
}

export function isWhole(s: UrlScope): boolean {
  return s.collectionIds.length === 0 && s.category.length === 0 && s.focus === 'all';
}

/** Query string for the API (`/reviews/today?…`, `/practice/modes?…`), without a leading '?'. */
export function scopeToApiQuery(s: UrlScope): string {
  const q = new URLSearchParams();
  if (s.collectionIds.length) {
    q.set('collectionIds', s.collectionIds.join(','));
    if (!s.nested) q.set('nested', 'false');
  }
  if (s.category.length) q.set('category', s.category.join(','));
  if (s.focus !== 'all') q.set('focus', s.focus);
  return q.toString();
}

/** Body form for POST /reviews/sessions; undefined for the whole queue. */
export function scopeToBody(s: UrlScope) {
  if (isWhole(s)) return undefined;
  return {
    ...(s.collectionIds.length ? { collectionIds: s.collectionIds, nested: s.nested } : {}),
    ...(s.category.length ? { category: s.category } : {}),
    focus: s.focus,
  };
}

/** The page URL for a scope, e.g. /review?collection=…&focus=overdue. */
export function scopeHref(path: string, s: UrlScope): string {
  const q = new URLSearchParams();
  if (s.collectionIds.length) q.set('collection', s.collectionIds.join(','));
  if (s.collectionIds.length && !s.nested) q.set('nested', 'false');
  if (s.category.length) q.set('category', s.category.join(','));
  if (s.focus !== 'all') q.set('focus', s.focus);
  const qs = q.toString();
  return qs ? `${path}?${qs}` : path;
}
