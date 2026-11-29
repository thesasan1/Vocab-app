'use client';

import { Badge } from '@/components/ui/badge';
import { useT } from '@/lib/i18n';
import { STATUS_TONE, type Entry } from '@/lib/vocabulary';

export function StatusBadge({ status }: { status: Entry['status'] }) {
  const t = useT();
  return <Badge tone={STATUS_TONE[status]}>{t.status[status]}</Badge>;
}

export function CategoryBadge({ category }: { category: Entry['category'] }) {
  const t = useT();
  return <Badge tone="muted">{t.categories[category].short}</Badge>;
}
