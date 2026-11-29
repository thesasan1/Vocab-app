import type { CategorySlug, EntryStatusValue } from '@vocab/shared';

export interface Summary {
  today: string;
  streak: { current: number; longest: number };
  entries: { total: number; byStatus: Partial<Record<EntryStatusValue, number>>; byCategory: Partial<Record<CategorySlug, number>> };
  last30: { reviews: number; remembered: number; difficult: number; forgotten: number; retention: number | null };
  retentionByCategory: { category: CategorySlug; attempts: number; retention: number | null }[];
  hardest: { entryId: string; term: string; category: CategorySlug; forgotten: number; difficult: number }[];
  dueToday: number;
}

export interface Activity {
  today: string;
  days: { date: string; remembered: number; difficult: number; forgotten: number }[];
}
