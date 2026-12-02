import { describe, expect, it } from 'vitest';
import { PLAN_LIMITS, PRO_PRICES, TRIAL_DAYS, regionForCountry, savingsPercent } from './billing.js';

describe('billing', () => {
  it('picks the Iranian region only for IR', () => {
    expect(regionForCountry('IR')).toBe('ir');
    expect(regionForCountry(' ir ')).toBe('ir');
    expect(regionForCountry('DE')).toBe('intl');
    expect(regionForCountry(null)).toBe('intl');
  });
  it('makes longer periods cheaper per month', () => {
    for (const region of ['ir', 'intl'] as const) {
      expect(savingsPercent(region, 1)).toBe(0);
      expect(savingsPercent(region, 3)).toBeGreaterThan(0);
      expect(savingsPercent(region, 12)).toBeGreaterThan(savingsPercent(region, 3));
      expect(PRO_PRICES[region].periods.map((p) => p.months)).toEqual([1, 3, 12]);
    }
  });
  it('gives Pro more than Free and a two-week trial', () => {
    expect(PLAN_LIMITS.pro.aiPerDay).toBeGreaterThan(PLAN_LIMITS.free.aiPerDay);
    expect(PLAN_LIMITS.pro.maxEntries).toBeNull();
    expect(TRIAL_DAYS).toBe(14);
  });
});
