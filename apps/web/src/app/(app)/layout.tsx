'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { FullPageSpinner } from '@/components/full-page-spinner';
import { useAuth } from '@/lib/auth';

/** Every route in this group requires a session; anonymous visitors go to sign in and come back. */
export default function AppLayout({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);
  if (status !== 'authenticated') return <FullPageSpinner />;
  return <AppShell>{children}</AppShell>;
}
