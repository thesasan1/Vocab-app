'use client';

import { savingsPercent, type BillingState, type Region } from '@vocab/shared';
import { Check, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth';
import { formatPrice, type PlansResponse } from '@/lib/billing';
import { LOCALE_META, useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Public pricing (D-048): Free and Pro, region picked from the visitor's IP with a manual switch. */
export function Pricing() {
  const { api, status } = useAuth();
  const { t, fmt, locale } = useI18n();
  const b = t.billing;
  const [region, setRegion] = useState<Region | null>(null);
  const [plans, setPlans] = useState<PlansResponse | null>(null);
  const [months, setMonths] = useState<1 | 3 | 12>(12);
  const [me, setMe] = useState<BillingState | null>(null);

  useEffect(() => {
    let alive = true;
    api.request<PlansResponse>(`/billing/plans${region ? `?region=${region}` : ''}`).then(
      (p) => alive && setPlans(p),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [api, region]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    api.request<BillingState>('/billing/me').then(setMe, () => undefined);
  }, [api, status]);

  const intl = LOCALE_META[locale].intl;
  const current = plans?.region ?? region;
  const period = plans?.pro.periods.find((p) => p.months === months);
  const price = (amount: number) => (plans ? formatPrice(amount, plans.pro.currency, intl, t, fmt) : '');

  return (
    <div className="space-y-8 pt-4">
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{b.pricingTitle}</h1>
        <p className="mt-3 text-muted-foreground">{b.pricingSubtitle(fmt.num(plans?.trialDays ?? 14))}</p>
      </div>

      <div className="flex flex-col items-center gap-3">
        <Segmented
          label={b.regionLabel}
          value={current ?? undefined}
          options={[
            ['ir', b.regionIr],
            ['intl', b.regionIntl],
          ]}
          onChange={(v) => setRegion(v as Region)}
          testId="region"
        />
        <Segmented
          label={b.periodLabel}
          value={String(months)}
          options={([1, 3, 12] as const).map((m) => {
            const pct = current ? savingsPercent(current, m) : 0;
            return [String(m), <>{b.months(m)}{pct > 0 && <span className="ms-1.5 rounded-full bg-success-soft px-1.5 py-0.5 text-xs font-semibold text-foreground">{b.save(fmt.num(pct))}</span>}</>];
          })}
          onChange={(v) => setMonths(Number(v) as 1 | 3 | 12)}
          testId="period"
        />
        {plans && plans.detectedRegion === plans.region && <p className="max-w-sm text-center text-xs text-muted-foreground">{b.regionHint}</p>}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex flex-col p-6" data-testid="plan-free">
          <h2 className="text-lg font-semibold">{b.free}</h2>
          <p className="mt-3 text-3xl font-semibold tracking-tight">{plans ? price(0) : <Skeleton className="h-9 w-32" />}</p>
          <p className="mt-1 text-sm text-muted-foreground">{b.forever}</p>
          <Features items={b.freeFeatures} />
          <div className="mt-6">
            {status === 'authenticated' ? (
              me?.tier === 'free' && <p className="text-sm font-medium text-muted-foreground">{b.currentPlan}</p>
            ) : (
              <Button asChild variant="secondary" className="w-full">
                <Link href="/signup">{b.startTrial}</Link>
              </Button>
            )}
          </div>
        </Card>

        <Card className="relative flex flex-col border-accent/50 p-6 ring-1 ring-accent/30" data-testid="plan-pro">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Sparkles className="size-5 text-accent" aria-hidden /> {b.pro}
            </h2>
            <Badge tone="accent">{b.popular}</Badge>
          </div>
          {plans && period ? (
            <>
              <p className="mt-3 text-3xl font-semibold tracking-tight" data-testid="pro-price">
                {price(period.amount)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {b.months(period.months)}
                {period.months > 1 && <> · {b.perMonth(price(period.amount / period.months))}</>}
              </p>
            </>
          ) : (
            <Skeleton className="mt-3 h-14 w-40" />
          )}
          <Features items={b.proFeatures} />
          <div className="mt-6 space-y-2">
            {status === 'authenticated' ? (
              <>
                <Button className="w-full" disabled={!plans?.checkoutAvailable}>
                  {b.upgrade}
                </Button>
                {plans && !plans.checkoutAvailable && <p className="text-center text-xs text-muted-foreground">{b.checkoutSoon}</p>}
              </>
            ) : (
              <Button asChild className="w-full">
                <Link href="/signup">{b.startTrial}</Link>
              </Button>
            )}
          </div>
        </Card>
      </div>

      <p className="mx-auto max-w-xl text-center text-sm text-muted-foreground">{b.prepaid}</p>
    </div>
  );
}

function Features({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-5 space-y-2.5 text-sm">
      {items.map((f) => (
        <li key={f} className="flex items-start gap-2.5">
          <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>{f}</span>
        </li>
      ))}
    </ul>
  );
}

function Segmented({ label, value, options, onChange, testId }: { label: string; value?: string; options: [string, ReactNode][]; onChange: (v: string) => void; testId: string }) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId} className="glass inline-flex flex-wrap justify-center rounded-2xl border p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn('rounded-xl px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground', value === v && 'bg-surface text-foreground shadow-sm')}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
