'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Dict } from './en';
import { dictFor, formatters, LOCALE_COOKIE, LOCALE_META, type Formatters, type Locale } from './config';

export * from './config';

interface I18nState {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  t: Dict;
  fmt: Formatters;
  /** True when this device chose a language (cookie), so the account's preference shouldn't override it. */
  explicit: boolean;
  setLocale(locale: Locale): void;
}

const I18nContext = createContext<I18nState | null>(null);

export function I18nProvider({ initialLocale, explicit: initialExplicit, children }: { initialLocale: Locale; explicit: boolean; children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [explicit, setExplicit] = useState(initialExplicit);

  const setLocale = useCallback((next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    document.documentElement.dir = LOCALE_META[next].dir;
    setLocaleState(next);
    setExplicit(true);
  }, []);

  const value = useMemo<I18nState>(
    () => ({ locale, dir: LOCALE_META[locale].dir, t: dictFor(locale), fmt: formatters(locale), explicit, setLocale }),
    [locale, explicit, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nState {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}

export function useT(): Dict {
  return useI18n().t;
}
