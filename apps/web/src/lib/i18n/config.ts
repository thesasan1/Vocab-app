import { en, type Dict } from './en';
import { fa } from './fa';

export const LOCALES = ['en', 'fa'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'vocab_locale';

export const LOCALE_META: Record<Locale, { label: string; dir: 'ltr' | 'rtl'; intl: string }> = {
  en: { label: 'English', dir: 'ltr', intl: 'en' },
  // fa-IR: Persian digits and the Solar Hijri calendar by default.
  fa: { label: 'فارسی', dir: 'rtl', intl: 'fa-IR' },
};

const DICTS: Record<Locale, Dict> = { en, fa };

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

export function dictFor(locale: Locale): Dict {
  return DICTS[locale];
}

/** Locale-aware formatting. Plain dates (YYYY-MM-DD) are calendar days and formatted in UTC so they never shift. */
export function formatters(locale: Locale) {
  const intl = LOCALE_META[locale].intl;
  return {
    num: (n: number) => n.toLocaleString(intl),
    /** A 0..1 share as a percent (90% / ۹۰٪). */
    percent: (x: number) => x.toLocaleString(intl, { style: 'percent', maximumFractionDigits: 0 }),
    /** A wall-clock time like "20:00" in the locale's style (8:00 PM / ۲۰:۰۰). */
    clock: (hhmm: string) => new Date(`1970-01-01T${hhmm}:00Z`).toLocaleTimeString(intl, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }),
    day: (ymd: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString(intl, { ...opts, timeZone: 'UTC' }),
    date: (iso: string | Date) => new Date(iso).toLocaleDateString(intl, { dateStyle: 'medium' }),
    /** Short weekday name, 0 = Sunday. */
    weekday: (d: number) => new Date(Date.UTC(2026, 10, 29 + d)).toLocaleDateString(intl, { weekday: 'short', timeZone: 'UTC' }),
    dateTime: (iso: string | Date) => new Date(iso).toLocaleString(intl, { dateStyle: 'medium', timeStyle: 'short' }),
  };
}

export type Formatters = ReturnType<typeof formatters>;

