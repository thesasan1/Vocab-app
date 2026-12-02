import type { BillingState, Currency, PlanLimits, PricePeriod, Region } from '@vocab/shared';
import type { Dict } from './i18n/en';
import type { Formatters } from './i18n/config';

export type { BillingState, Region };

export interface PlansResponse {
  region: Region;
  detectedRegion: Region;
  trialDays: number;
  limits: Record<'free' | 'pro', PlanLimits>;
  pro: { currency: Currency; periods: PricePeriod[] };
  checkoutAvailable: boolean;
}

/** A price in the locale's digits: "99,000 toman" / "۹۹٬۰۰۰ تومان", or "$4.99". */
export function formatPrice(amount: number, currency: Currency, locale: string, t: Dict, fmt: Formatters): string {
  if (currency === 'IRT') return t.billing.toman(fmt.num(Math.round(amount)));
  return (amount / 100).toLocaleString(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: amount % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}

/** Whole days left until `iso`, at least 1 while it is still in the future. */
export function daysLeft(iso: string, now = Date.now()): number {
  return Math.max(1, Math.ceil((new Date(iso).getTime() - now) / 86_400_000));
}
