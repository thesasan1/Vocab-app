'use client';

import { Loader2 } from 'lucide-react';
import { useT } from '@/lib/i18n';

export function FullPageSpinner({ label }: { label?: string }) {
  const t = useT();
  return (
    <div role="status" className="grid min-h-dvh place-items-center">
      <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
      <span className="sr-only">{label ?? t.common.loading}</span>
    </div>
  );
}
