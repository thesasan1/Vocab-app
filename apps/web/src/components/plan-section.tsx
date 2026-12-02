'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Section } from '@/components/settings-sections';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth';
import { daysLeft, type BillingState } from '@/lib/billing';
import { useI18n } from '@/lib/i18n';

/** Settings: the current plan, trial or paid period, and usage against the plan's limits (D-048). */
export function PlanSection() {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const [state, setState] = useState<BillingState | null>(null);

  useEffect(() => {
    let alive = true;
    api.request<BillingState>('/billing/me').then((s) => alive && setState(s), () => undefined);
    return () => {
      alive = false;
    };
  }, [api]);

  const b = t.billing;
  return (
    <Section title={b.planTitle} testId="plan">
      {!state ? (
        <Skeleton className="h-24" />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={state.tier === 'pro' ? 'accent' : 'neutral'}>{state.inTrial ? b.proTrial : state.tier === 'pro' ? b.pro : b.free}</Badge>
            <p className="text-sm text-muted-foreground" data-testid="plan-status">
              {state.inTrial ? b.trialLeft(daysLeft(state.trialEndsAt), fmt.date(state.trialEndsAt)) : state.tier === 'pro' && state.proUntil ? b.proUntil(fmt.date(state.proUntil)) : b.freeNow}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Usage label={b.words} used={state.usage.entries} limit={state.limits.maxEntries} />
            <Usage label={b.aiToday} used={state.usage.aiLast24h} limit={state.limits.aiPerDay} />
          </div>
          <Button asChild variant={state.tier === 'pro' && !state.inTrial ? 'secondary' : 'primary'}>
            <Link href="/pricing">{b.seePlans}</Link>
          </Button>
        </div>
      )}
    </Section>
  );
}

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const { t, fmt } = useI18n();
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{limit === null ? t.billing.unlimited(fmt.num(used)) : t.billing.used(fmt.num(used), fmt.num(limit))}</span>
      </div>
      {limit !== null && (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className={pct >= 90 ? 'h-full rounded-full bg-warning' : 'h-full rounded-full bg-accent'} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}
