'use client';

import { MoreHorizontal, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useI18n, useT } from '@/lib/i18n';
import { isActive, NAV } from '@/lib/navigation';
import { useUnreadCount } from '@/lib/use-unread';
import { cn } from '@/lib/utils';

/**
 * Responsive shell: a sidebar on desktop, a bottom bar on mobile with Daily
 * Review in the centre and Quick Add always one tap away (AGENTS.md §3).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const t = useT();
  const [moreOpen, setMoreOpen] = useState(false);
  const unread = useUnreadCount(pathname);
  useEffect(() => setMoreOpen(false), [pathname]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-card">
        {t.common.skipToContent}
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-e bg-surface/60 px-4 py-5 backdrop-blur lg:flex">
        <Link href="/dashboard" className="px-2" aria-label={t.common.vocabHome}>
          <Logo />
        </Link>
        <Button asChild className="mt-6 w-full justify-start">
          <Link href="/notebook/new">
            <Plus aria-hidden /> {t.common.quickAdd}
          </Link>
        </Button>
        <nav aria-label={t.nav.main} className="mt-5 flex-1 space-y-0.5">
          {NAV.map(({ href, key, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground',
                  active && 'bg-accent-soft text-accent-soft-foreground hover:bg-accent-soft hover:text-accent-soft-foreground',
                )}
              >
                <Icon className="size-[18px]" aria-hidden />
                {t.nav[key]}
                {key === 'notifications' && <UnreadBadge count={unread} />}
              </Link>
            );
          })}
        </nav>
        <div className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap gap-2">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
          {user && <p className="truncate px-1 text-xs text-muted-foreground">{user.email}</p>}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/80 px-4 backdrop-blur lg:hidden">
        <Link href="/dashboard" aria-label={t.common.vocabHome}>
          <Logo />
        </Link>
        <Button asChild size="sm">
          <Link href="/notebook/new">
            <Plus aria-hidden /> {t.common.add}
          </Link>
        </Button>
      </header>

      <main id="main" tabIndex={-1} className="min-w-0 px-4 pb-28 pt-6 outline-none sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
        <div key={pathname} className="mx-auto max-w-5xl animate-enter">
          {children}
        </div>
      </main>

      <MobileNav pathname={pathname} moreOpen={moreOpen} setMoreOpen={setMoreOpen} unread={unread} />
    </div>
  );
}

function MobileNav({ pathname, moreOpen, setMoreOpen, unread }: { pathname: string; moreOpen: boolean; setMoreOpen: (v: boolean) => void; unread: number }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const t = useT();
  const primary = NAV.filter((n) => n.mobile);
  const rest = NAV.filter((n) => !n.mobile);
  const moreActive = rest.some((n) => isActive(pathname, n.href));

  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const closeSheet = useCallback(() => {
    setMoreOpen(false);
    moreButtonRef.current?.focus(); // give focus back to the control that opened the sheet
  }, [setMoreOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    sheetRef.current?.querySelector<HTMLElement>('a,button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return closeSheet();
      if (e.key !== 'Tab' || !sheetRef.current) return;
      // Keep Tab inside the modal sheet (aria-modal).
      const items = [...sheetRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])')];
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const inside = sheetRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen, closeSheet]);

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label={t.common.closeMenu} tabIndex={-1} className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={closeSheet} />
          <div ref={sheetRef} role="dialog" aria-modal="true" aria-label={t.common.moreSections} className="absolute inset-x-3 bottom-24 animate-enter rounded-2xl border bg-surface p-2 shadow-card">
            {rest.map(({ href, key, Icon }) => (
              <Link key={href} href={href} aria-current={isActive(pathname, href) ? 'page' : undefined} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium hover:bg-surface-2 aria-[current=page]:text-accent">
                <Icon className="size-[18px]" aria-hidden /> {t.nav[key]}
                {key === 'notifications' && <UnreadBadge count={unread} />}
              </Link>
            ))}
            <div className="flex items-center justify-between border-t px-3 pb-1 pt-3">
              <span className="text-sm text-muted-foreground">{t.common.theme}</span>
              <ThemeToggle />
            </div>
            <div className="flex items-center justify-between px-3 pb-1 pt-3">
              <span className="text-sm text-muted-foreground">{t.common.language}</span>
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      )}
      <nav aria-label={t.nav.main} className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <ul className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {primary.slice(0, 2).map((n) => (
            <TabLink key={n.href} href={n.href} navKey={n.key} Icon={n.Icon} active={isActive(pathname, n.href)} />
          ))}
          <li className="flex justify-center">
            <Link
              href="/review"
              aria-current={isActive(pathname, '/review') ? 'page' : undefined}
              className="-mt-6 grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground shadow-card ring-4 ring-background transition-transform active:scale-95"
            >
              <NAVIcon href="/review" />
              <span className="sr-only">{t.nav.review}</span>
            </Link>
          </li>
          {primary.slice(3).map((n) => (
            <TabLink key={n.href} href={n.href} navKey={n.key} Icon={n.Icon} active={isActive(pathname, n.href)} />
          ))}
          <li>
            <button
              ref={moreButtonRef}
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(!moreOpen)}
              className={cn('flex w-full flex-col items-center gap-1 text-[11px] font-medium text-muted-foreground', (moreOpen || moreActive) && 'text-accent')}
            >
              <span className="relative">
                {moreOpen ? <X className="size-5" aria-hidden /> : <MoreHorizontal className="size-5" aria-hidden />}
                {unread > 0 && !moreOpen && <span aria-hidden className="absolute -end-1 -top-0.5 size-2 rounded-full bg-danger ring-2 ring-background" />}
              </span>
              {t.common.more}
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}

function NAVIcon({ href }: { href: string }) {
  const item = NAV.find((n) => n.href === href)!;
  return <item.Icon className="size-6" aria-hidden />;
}

function TabLink({ href, navKey, Icon, active }: { href: string; navKey: (typeof NAV)[number]['key']; Icon: (typeof NAV)[number]['Icon']; active: boolean }) {
  const t = useT();
  return (
    <li>
      <Link href={href} aria-current={active ? 'page' : undefined} className={cn('flex flex-col items-center gap-1 text-[11px] font-medium text-muted-foreground', active && 'text-accent')}>
        <Icon className="size-5" aria-hidden />
        {navKey === 'notebook' ? t.nav.notebookShort : t.nav[navKey]}
      </Link>
    </li>
  );
}

function UnreadBadge({ count }: { count: number }) {
  const { t, fmt } = useI18n();
  if (count <= 0) return null;
  return (
    <span className="ms-auto rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-semibold leading-none text-accent-foreground" aria-label={t.inbox.unreadCount(count)}>
      {fmt.num(Math.min(count, 99))}
    </span>
  );
}
