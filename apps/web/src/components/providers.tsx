'use client';

import { ThemeProvider } from 'next-themes';
import { useEffect, useRef, type ReactNode } from 'react';
import { useAuth, AuthProvider } from '@/lib/auth';
import { ServiceWorker } from '@/components/service-worker';
import { I18nProvider, isLocale, useI18n, type Locale } from '@/lib/i18n';

export function Providers({ children, locale, explicitLocale }: { children: ReactNode; locale: Locale; explicitLocale: boolean }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <I18nProvider initialLocale={locale} explicit={explicitLocale}>
        <AuthProvider>
          <LocaleSync />
          <ServiceWorker />
          {children}
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

/**
 * After sign-in, adopt the account's interface language unless this device
 * already chose one (a new device follows the account; a choice made here wins).
 */
function LocaleSync() {
  const { status, api } = useAuth();
  const { explicit, locale, setLocale } = useI18n();
  const done = useRef(false);
  useEffect(() => {
    if (status !== 'authenticated' || explicit || done.current) return;
    done.current = true;
    api
      .request<{ interfaceLanguage: string }>('/me/settings')
      .then((s) => {
        if (isLocale(s.interfaceLanguage) && s.interfaceLanguage !== locale) setLocale(s.interfaceLanguage);
      })
      .catch(() => undefined);
  }, [status, explicit, locale, api, setLocale]);
  return null;
}
