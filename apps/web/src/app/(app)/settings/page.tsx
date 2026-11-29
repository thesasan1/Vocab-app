'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/lib/auth';

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await logout().catch(() => undefined);
    router.replace('/login');
  }

  return (
    <>
      <PageHeader title="Settings" description="Your account and preferences." />
      <div className="space-y-4">
        <Card className="divide-y">
          <Row label="Email" value={user?.email ?? ''} note={user?.emailVerified ? 'Confirmed' : 'Not confirmed yet'} />
          <Row label="Name" value={user?.name ?? 'Not set'} />
          <div className="flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-medium">Appearance</p>
              <p className="text-sm text-muted-foreground">Light, dark, or follow your device.</p>
            </div>
            <ThemeToggle />
          </div>
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="text-sm font-medium">Sign out</p>
            <p className="text-sm text-muted-foreground">End this session on this device.</p>
          </div>
          <Button variant="secondary" onClick={signOut} loading={busy}>
            <LogOut aria-hidden /> Sign out
          </Button>
        </Card>
        <p className="px-1 text-sm text-muted-foreground">Learning preferences, reminders, sessions and account deletion arrive with the next settings update.</p>
      </div>
    </>
  );
}

function Row({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-5">
      <p className="text-sm font-medium">{label}</p>
      <p className="min-w-0 truncate text-sm text-muted-foreground">
        {value}
        {note && <span className="ms-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs">{note}</span>}
      </p>
    </div>
  );
}
