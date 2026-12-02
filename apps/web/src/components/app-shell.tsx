'use client';

import { Bell, BookOpen, Home, MoreHorizontal, Plus, Repeat2, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { isActive, NAV } from '@/lib/navigation';
import { useDueCount } from '@/lib/use-due';
import { useUnreadCount } from '@/lib/use-unread';
import { cn } from '@/lib/utils';

/**
 * Responsive shell: a sidebar on desktop, a bottom bar on mobile with Daily
 * Review in the centre and Quick Add always one tap away (AGENTS.md §3).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { t, fmt } = useI18n();
  const [moreOpen, setMoreOpen] = useState(false);
  const unread = useUnreadCount(pathname);
  const due = useDueCount(pathname);
  const scrolled = useScrolled();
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
      <header className={cn('sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4 backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-200 lg:hidden', scrolled ? 'bg-background/85 shadow-[0_6px_20px_-12px_oklch(0.2_0.02_265/0.25)]' : 'border-transparent bg-background')}>
        <Link href="/dashboard" aria-label={t.common.vocabHome}>
          <Logo />
        </Link>
        <Link
          href="/notifications"
          aria-label={unread > 0 ? `${t.nav.notifications}, ${t.inbox.unreadCount(unread)}` : t.nav.notifications}
          aria-current={isActive(pathname, '/notifications') ? 'page' : undefined}
          data-testid="bell"
          className="relative grid size-10 place-items-center rounded-full border bg-surface text-muted-foreground shadow-card transition-colors hover:text-foreground aria-[current=page]:text-accent"
        >
          <Bell className="size-[18px]" aria-hidden />
          {unread > 0 && (
            <span aria-hidden className="absolute -end-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-none text-danger-foreground ring-2 ring-background">
              {fmt.num(Math.min(unread, 99))}
            </span>
          )}
        </Link>
      </header>

      <main id="main" tabIndex={-1} className="min-w-0 px-4 pb-32 pt-6 outline-none sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
        <div key={pathname} className="mx-auto max-w-5xl animate-enter">
          {children}
        </div>
      </main>

      <MobileNav pathname={pathname} moreOpen={moreOpen} setMoreOpen={setMoreOpen} unread={unread} due={due} />
    </div>
  );
}

function MobileNav({ pathname, moreOpen, setMoreOpen, unread, due }: { pathname: string; moreOpen: boolean; setMoreOpen: (v: boolean) => void; unread: number; due: number }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const { t, fmt } = useI18n();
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
          <button aria-label={t.common.closeMenu} tabIndex={-1} className="absolute inset-0 animate-fade bg-black/40 backdrop-blur-[2px]" onClick={closeSheet} />
          <div ref={sheetRef} role="dialog" aria-modal="true" aria-label={t.common.moreSections} className="absolute inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] animate-sheet rounded-3xl border bg-surface p-3 shadow-card">
            <div className="grid grid-cols-3 gap-1.5">
              {rest.map(({ href, key, Icon }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive(pathname, href) ? 'page' : undefined}
                  className="group flex flex-col items-center gap-2 rounded-2xl px-2 py-3 text-center text-xs font-medium transition-colors hover:bg-surface-2 aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-soft-foreground"
                >
                  <span className="relative grid size-11 place-items-center rounded-2xl bg-surface-2 text-foreground transition-colors group-aria-[current=page]:bg-accent group-aria-[current=page]:text-accent-foreground">
                    <Icon className="size-5" aria-hidden />
                    {key === 'notifications' && unread > 0 && (
                      <span className="absolute -end-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-none text-danger-foreground ring-2 ring-surface" aria-label={t.inbox.unreadCount(unread)}>
                        {fmt.num(Math.min(unread, 99))}
                      </span>
                    )}
                  </span>
                  {t.nav[key]}
                </Link>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between border-t px-2 pb-1 pt-3">
              <span className="text-sm text-muted-foreground">{t.common.theme}</span>
              <ThemeToggle />
            </div>
            <div className="flex items-center justify-between px-2 pb-1 pt-3">
              <span className="text-sm text-muted-foreground">{t.common.language}</span>
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      )}
      <nav aria-label={t.nav.main} className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
        {/* Bar surface with a notch cut around the Quick Add button; the drop-shadows draw the top hairline along the curve. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col [filter:drop-shadow(0_-1px_0_var(--border))_drop-shadow(0_-8px_24px_oklch(0.2_0.02_265/0.08))]">
          <div className="flex h-16">
            <div className="flex-1 bg-surface" />
            <svg viewBox="0 0 100 64" className="h-16 w-[100px] shrink-0 fill-surface" preserveAspectRatio="none">
              <path d="M0 0H8C16 0 15 6 19 12A34 34 0 0 0 81 12C85 6 84 0 92 0H100V64H0Z" />
            </svg>
            <div className="flex-1 bg-surface" />
          </div>
          <div className="flex-1 bg-surface pb-[env(safe-area-inset-bottom)]" />
        </div>
        <ul className="relative mx-auto grid h-16 max-w-md grid-cols-5 items-center px-1">
          <Tab href="/dashboard" label={t.nav.homeShort} Icon={Home} active={isActive(pathname, '/dashboard')} />
          <Tab href="/notebook" label={t.nav.notebookShort} Icon={BookOpen} active={isActive(pathname, '/notebook') && pathname !== '/notebook/new'} />
          <li className="flex justify-center">
            <Link
              href="/notebook/new"
              aria-label={t.common.quickAdd}
              aria-current={pathname === '/notebook/new' ? 'page' : undefined}
              data-testid="fab"
              className="-mt-9 grid size-14 place-items-center rounded-full bg-accent text-accent-foreground shadow-[0_8px_20px_-4px_color-mix(in_oklch,var(--accent)_55%,transparent)] transition-transform duration-200 hover:brightness-110 active:scale-90"
            >
              <Plus className="size-7" strokeWidth={2.25} aria-hidden />
            </Link>
          </li>
          <Tab href="/review" label={t.nav.reviewShort} Icon={Repeat2} active={isActive(pathname, '/review')} badge={due > 0 ? { text: fmt.num(Math.min(due, 99)), suffix: t.common.dueSuffix } : undefined} />
          <li>
            <button
              ref={moreButtonRef}
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(!moreOpen)}
              className="group flex w-full flex-col items-center gap-1 py-1 text-[11px] font-medium text-muted-foreground aria-expanded:text-accent-soft-foreground"
              data-active={moreActive || undefined}
            >
              <span className={cn('relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-200', (moreOpen || moreActive) && 'bg-accent-soft text-accent-soft-foreground')}>
                {moreOpen ? <X className="size-5" aria-hidden /> : <MoreHorizontal className="size-5" aria-hidden />}
              </span>
              <span className={cn((moreOpen || moreActive) && 'font-semibold text-accent-soft-foreground')}>{t.common.more}</span>
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}

function Tab({ href, label, Icon, active, badge }: { href: string; label: string; Icon: LucideIcon; active: boolean; badge?: { text: string; suffix: string } }) {
  return (
    <li>
      {/* The badge comes after the label in the DOM so the accessible name ("Review 5 due") starts with the visible text. */}
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className="relative flex flex-col items-center gap-1 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <span className={cn('grid h-8 w-14 place-items-center rounded-full transition-[background-color,color] duration-200', active && 'bg-accent-soft text-accent-soft-foreground')}>
          <Icon className={cn('size-5 transition-transform duration-200', active && 'scale-110')} strokeWidth={active ? 2.25 : 2} aria-hidden />
        </span>
        <span className={cn(active && 'font-semibold text-accent-soft-foreground')}>{label}</span>
        {badge && (
          <span className="absolute left-1/2 top-0 grid h-4 min-w-4 translate-x-[3px] place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-accent-foreground ring-2 ring-surface">
            {badge.text}
            <span className="sr-only"> {badge.suffix}</span>
          </span>
        )}
      </Link>
    </li>
  );
}

/** True once the page has scrolled a little; the phone top bar only shows its edge then. */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return scrolled;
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
