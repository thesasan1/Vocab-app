import { describe, expect, it } from 'vitest';
import { en } from './i18n/en';
import { formatters } from './i18n/config';
import { daysLeft, formatPrice } from './billing';

describe('billing helpers', () => {
  const fmt = formatters('en');
  it('formats toman and dollars', () => {
    expect(formatPrice(99_000, 'IRT', 'en-US', en, fmt)).toBe('99,000 toman');
    expect(formatPrice(3_999, 'USD', 'en-US', en, fmt)).toBe('$39.99');
    expect(formatPrice(0, 'USD', 'en-US', en, fmt)).toBe('$0');
  });
  it('counts days left, at least one', () => {
    const now = Date.UTC(2026, 11, 2);
    expect(daysLeft(new Date(now + 14 * 86_400_000).toISOString(), now)).toBe(14);
    expect(daysLeft(new Date(now + 1000).toISOString(), now)).toBe(1);
  });
});
