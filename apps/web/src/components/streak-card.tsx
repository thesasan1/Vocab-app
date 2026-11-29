'use client';

import { ChevronRight, Flame } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import type { Summary } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

/** Dashboard tile: current streak and 30-day recall, linking to Analytics. Hidden until there's something to show. */
export function StreakCard({ className }: { className?: string }) {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const [s, setS] = useState<Summary | null>(null);
  useEffect(() => {
    api.request<Summary>('/analytics/summary').then(setS, () => setS(null));
  }, [api]);
  if (!s || (s.streak.longest === 0 && s.last30.reviews === 0)) return null;
  return (
    <Card className={className}>
      <Link href="/analytics" className="flex items-center gap-4 p-5" data-testid="streak-card">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-warning-soft text-warning">
          <Flame className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted-foreground">{t.stats.streak}</span>
          <span className="block text-xl font-semibold">{t.stats.streakDays(s.streak.current)}</span>
        </span>
        {s.last30.retention !== null && (
          <span className="text-end">
            <span className="block text-xs text-muted-foreground">{t.stats.retention30}</span>
            <span className="block font-semibold tabular-nums">{fmt.num(s.last30.retention)}%</span>
          </span>
        )}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
      </Link>
    </Card>
  );
}
