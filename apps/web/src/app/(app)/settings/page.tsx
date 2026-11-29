'use client';

import { Download, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { PageHeader } from '@/components/page-header';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { useInstallPrompt } from '@/lib/use-install-prompt';

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { state: installState, install } = useInstallPrompt();

  async function signOut() {
    setBusy(true);
    await logout().catch(() => undefined);
    router.replace('/login');
  }

  return (
    <>
      <PageHeader title={t.settings.title} description={t.settings.subtitle} />
      <div className="space-y-4">
        <Card className="divide-y">
          <Row label={t.settings.email} value={user?.email ?? ''} ltr note={user?.emailVerified ? t.settings.confirmed : t.settings.notConfirmed} />
          <Row label={t.settings.name} value={user?.name ?? t.common.notSet} />
          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-medium">{t.settings.language}</p>
              <p className="text-sm text-muted-foreground">{t.settings.languageHint}</p>
            </div>
            <LanguageSwitcher />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-medium">{t.settings.appearance}</p>
              <p className="text-sm text-muted-foreground">{t.settings.appearanceHint}</p>
            </div>
            <ThemeToggle />
          </div>
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5" data-testid="install-card">
          <div className="min-w-0 max-w-md">
            <p className="text-sm font-medium">{t.install.title}</p>
            <p className="text-sm text-muted-foreground">
              {installState === 'installed' ? t.install.installed : installState === 'ios' ? t.install.ios : installState === 'available' ? t.install.hint : t.install.unsupported}
            </p>
          </div>
          {installState === 'available' && (
            <Button onClick={install}>
              <Download aria-hidden /> {t.install.button}
            </Button>
          )}
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="text-sm font-medium">{t.settings.signOut}</p>
            <p className="text-sm text-muted-foreground">{t.settings.signOutHint}</p>
          </div>
          <Button variant="secondary" onClick={signOut} loading={busy}>
            <LogOut className="rtl:rotate-180" aria-hidden /> {t.settings.signOut}
          </Button>
        </Card>
        <p className="px-1 text-sm text-muted-foreground">{t.settings.comingSoon}</p>
      </div>
    </>
  );
}

function Row({ label, value, note, ltr }: { label: string; value: string; note?: string; ltr?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-5">
      <p className="text-sm font-medium">{label}</p>
      <p className="min-w-0 truncate text-sm text-muted-foreground">
        <bdi dir={ltr ? 'ltr' : 'auto'}>{value}</bdi>
        {note && <span className="ms-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs">{note}</span>}
      </p>
    </div>
  );
}
