import { cookies } from 'next/headers';
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { DEFAULT_LOCALE, LOCALE_COOKIE, dictFor, isLocale } from '@/lib/i18n/config';

export default async function NotFound() {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  const t = dictFor(isLocale(v) ? v : DEFAULT_LOCALE);
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <Logo className="justify-center" />
        <h1 className="mt-8 text-2xl font-semibold">{t.notFound.title}</h1>
        <p className="mt-2 text-muted-foreground">{t.notFound.body}</p>
        <Button asChild className="mt-6">
          <Link href="/">{t.common.goHome}</Link>
        </Button>
      </div>
    </main>
  );
}
