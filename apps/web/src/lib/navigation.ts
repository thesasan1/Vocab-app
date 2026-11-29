import { BarChart3, Bell, BookOpen, Dumbbell, LayoutDashboard, Repeat2, Settings, Sparkles, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** Shown in the mobile bottom bar; the rest live under "More". */
  mobile?: boolean;
}

/** The eight primary sections (AGENTS.md §3). Daily Review is the primary action. */
export const NAV: readonly NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard, mobile: true },
  { href: '/notebook', label: 'My Notebook', Icon: BookOpen, mobile: true },
  { href: '/review', label: 'Daily Review', Icon: Repeat2, mobile: true },
  { href: '/practice', label: 'Practice', Icon: Dumbbell, mobile: true },
  { href: '/assistant', label: 'AI Assistant', Icon: Sparkles },
  { href: '/analytics', label: 'Analytics', Icon: BarChart3 },
  { href: '/notifications', label: 'Notifications', Icon: Bell },
  { href: '/settings', label: 'Settings', Icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
