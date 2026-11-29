'use client';

import { RotateCcw, WifiOff } from 'lucide-react';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';

/** Served by the service worker when a page can't be reached. Holds no user data. */
export default function OfflinePage() {
  const t = useT();
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <Logo className="justify-center" />
        <span className="mx-auto mt-10 grid size-14 place-items-center rounded-2xl bg-surface-2 text-muted-foreground">
          <WifiOff className="size-7" aria-hidden />
        </span>
        <h1 className="mt-5 text-2xl font-semibold">{t.offline.title}</h1>
        <p className="mt-2 text-muted-foreground">{t.offline.body}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          <RotateCcw aria-hidden /> {t.offline.retry}
        </Button>
      </div>
    </main>
  );
}
