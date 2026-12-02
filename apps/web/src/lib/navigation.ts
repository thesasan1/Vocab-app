import { BarChart3, Bell, BookOpen, Dumbbell, FolderTree, Inbox, LayoutDashboard, Repeat2, Settings, Sparkles, type LucideIcon } from 'lucide-react';
import type { Dict } from './i18n/en';

export interface NavItem {
  href: string;
  /** Key into `t.nav`. */
  key: keyof Dict['nav'];
  Icon: LucideIcon;
  /** Has its own tab in the mobile bottom bar; the rest live under "More" (Quick Add is the centre button). */
  mobile?: boolean;
}

/** The primary sections (AGENTS.md §3). Daily Review is the primary action. */
export const NAV: readonly NavItem[] = [
  { href: '/dashboard', key: 'dashboard', Icon: LayoutDashboard, mobile: true },
  { href: '/notebook', key: 'notebook', Icon: BookOpen, mobile: true },
  { href: '/review', key: 'review', Icon: Repeat2, mobile: true },
  { href: '/inbox', key: 'learningInbox', Icon: Inbox },
  { href: '/collections', key: 'collections', Icon: FolderTree },
  { href: '/practice', key: 'practice', Icon: Dumbbell },
  { href: '/assistant', key: 'assistant', Icon: Sparkles },
  { href: '/analytics', key: 'analytics', Icon: BarChart3 },
  { href: '/notifications', key: 'notifications', Icon: Bell },
  { href: '/settings', key: 'settings', Icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
