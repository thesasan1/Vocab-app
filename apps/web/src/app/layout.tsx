import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_META, dictFor, isLocale, type Locale } from '@/lib/i18n/config';
import './globals.css';

async function requestLocale(): Promise<{ locale: Locale; explicit: boolean }> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? { locale: v, explicit: true } : { locale: DEFAULT_LOCALE, explicit: false };
}

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await requestLocale();
  return {
    title: { default: 'Vocab', template: '%s · Vocab' },
    description: dictFor(locale).meta.description,
    applicationName: 'Vocab',
    appleWebApp: { capable: true, title: 'Vocab', statusBarStyle: 'default' },
    icons: {
      icon: [
        { url: '/icons/favicon-16.png', sizes: '16x16', type: 'image/png' },
        { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
        { url: '/icons/icon.svg', type: 'image/svg+xml' },
      ],
      apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9f9fc' },
    { media: '(prefers-color-scheme: dark)', color: '#16171d' },
  ],
};

/** The locale comes from a cookie so the server renders the right language and direction from the first byte. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, explicit } = await requestLocale();
  return (
    <html lang={locale} dir={LOCALE_META[locale].dir} suppressHydrationWarning>
      <body>
        <Providers locale={locale} explicitLocale={explicit}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
