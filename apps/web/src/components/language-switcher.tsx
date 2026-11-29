'use client';

import { Languages } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { LOCALES, LOCALE_META, useI18n, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** English / فارسی toggle. Saves on this device (cookie) and, when signed in, to the account. */
export function LanguageSwitcher({ className, compact }: { className?: string; compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  const { status, api } = useAuth();

  function choose(next: Locale) {
    if (next === locale) return;
    setLocale(next);
    if (status === 'authenticated') void api.request('/me/settings', { method: 'PATCH', body: { interfaceLanguage: next } }).catch(() => undefined);
  }

  return (
    <div role="radiogroup" aria-label={t.common.language} className={cn('inline-flex items-center rounded-xl border bg-surface-2 p-0.5', className)}>
      {compact && <Languages className="mx-1.5 size-4 text-muted-foreground" aria-hidden />}
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={locale === l}
          lang={l}
          onClick={() => choose(l)}
          className={cn('h-8 rounded-[10px] px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground', locale === l && 'bg-surface text-foreground shadow-sm', l === 'fa' && 'font-[family-name:var(--font-fa)]')}
        >
          {LOCALE_META[l].label}
        </button>
      ))}
    </div>
  );
}
