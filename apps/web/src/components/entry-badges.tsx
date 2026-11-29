import { Badge } from '@/components/ui/badge';
import { CATEGORY_SHORT, STATUS_META, type Entry } from '@/lib/vocabulary';

export function StatusBadge({ status }: { status: Entry['status'] }) {
  const m = STATUS_META[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function CategoryBadge({ category }: { category: Entry['category'] }) {
  return <Badge tone="muted">{CATEGORY_SHORT[category]}</Badge>;
}
