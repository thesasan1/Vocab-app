/**
 * Plans and prices (D-048). One paid tier, Pro, sold as prepaid periods: no card on file and no
 * automatic renewal, so nobody is charged by surprise. Every new account starts with a free Pro trial.
 * Free keeps the whole learning loop (reviews, practice, reminders); Pro lifts the notebook size and AI limits.
 */
export const TRIAL_DAYS = 14;

export type Tier = 'free' | 'pro';
export type Region = 'ir' | 'intl';
export type Currency = 'IRT' | 'USD';

export interface PlanLimits {
  /** Words in the notebook (archived included, deleted excluded); null = unlimited. */
  maxEntries: number | null;
  /** AI assistant requests per rolling 24 hours. */
  aiPerDay: number;
}

export const PLAN_LIMITS: Record<Tier, PlanLimits> = {
  free: { maxEntries: 200, aiPerDay: 10 },
  pro: { maxEntries: null, aiPerDay: 100 },
};

export interface PricePeriod {
  months: 1 | 3 | 12;
  /** In the currency's smallest unit used for display: whole toman for IRT, cents for USD. */
  amount: number;
}

export const PRO_PRICES: Record<Region, { currency: Currency; periods: PricePeriod[] }> = {
  ir: {
    currency: 'IRT',
    periods: [
      { months: 1, amount: 99_000 },
      { months: 3, amount: 249_000 },
      { months: 12, amount: 790_000 },
    ],
  },
  intl: {
    currency: 'USD',
    periods: [
      { months: 1, amount: 499 },
      { months: 3, amount: 1_299 },
      { months: 12, amount: 3_999 },
    ],
  },
};

/** Iran (by IP country) pays in toman through an Iranian gateway; everyone else in USD. */
export function regionForCountry(country: string | null | undefined): Region {
  return country?.trim().toUpperCase() === 'IR' ? 'ir' : 'intl';
}

/** Whole-number percent saved per month against paying monthly (0 for the monthly period). */
export function savingsPercent(region: Region, months: PricePeriod['months']): number {
  const periods = PRO_PRICES[region].periods;
  const monthly = periods.find((p) => p.months === 1)!.amount;
  const period = periods.find((p) => p.months === months);
  if (!period || months === 1) return 0;
  return Math.round((1 - period.amount / (monthly * months)) * 100);
}

export function isRegion(v: unknown): v is Region {
  return v === 'ir' || v === 'intl';
}

/** What the API returns for the signed-in user's plan. */
export interface BillingState {
  tier: Tier;
  inTrial: boolean;
  trialEndsAt: string;
  proUntil: string | null;
  limits: PlanLimits;
  usage: { entries: number; aiLast24h: number };
}

/** A limit was reached: HTTP 402 with this code. */
export const PLAN_LIMIT_CODE = 'PLAN_LIMIT';
export type PlanLimitKind = 'entries' | 'ai';
