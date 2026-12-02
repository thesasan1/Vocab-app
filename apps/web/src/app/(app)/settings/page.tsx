'use client';

import { Download, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { PageHeader } from '@/components/page-header';
import { PlanSection } from '@/components/plan-section';
import { SettingsNav } from '@/components/settings-nav';
import { AutomationSection, DeleteAccountSection, DevicesSection, NotificationTypesSection, PasswordSection, PreferencesSection, ProfileSection, RemindersSection, Section } from '@/components/settings-sections';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { useInstallPrompt } from '@/lib/use-install-prompt';

export default function SettingsPage() {
  const { logout } = useAuth();
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [devicesKey, setDevicesKey] = useState(0);
  const { state: installState, install } = useInstallPrompt();

  async function signOut() {
    setBusy(true);
    await logout().catch(() => undefined);
    router.replace('/login');
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.settings.title} description={t.settings.subtitle} />
      <SettingsNav />
      <div className="space-y-4">
        <ProfileSection />
        <PlanSection />

        <Section title={t.settings.appearance} testId="appearance">
          <div className="space-y-4">
            <Row label={t.settings.language} hint={t.settings.languageHint}>
              <LanguageSwitcher />
            </Row>
            <Row label={t.common.theme} hint={t.settings.appearanceHint}>
              <ThemeToggle />
            </Row>
          </div>
        </Section>

        <PreferencesSection />
        <AutomationSection />
        <RemindersSection />
        <NotificationTypesSection />

        <Section title={t.install.title} testId="install-card">
          <Row
            label={installState === 'installed' ? t.install.installed : t.install.title}
            hint={installState === 'installed' ? undefined : installState === 'ios' ? t.install.ios : installState === 'available' ? t.install.hint : t.install.unsupported}
          >
            {installState === 'available' && (
              <Button onClick={install}>
                <Download aria-hidden /> {t.install.button}
              </Button>
            )}
          </Row>
        </Section>

        <PasswordSection onChanged={() => setDevicesKey((k) => k + 1)} />
        <DevicesSection reloadKey={devicesKey} />

        <Section title={t.settings.signOut} testId="sign-out">
          <Row label={t.settings.signOutHint}>
            <Button variant="secondary" onClick={signOut} loading={busy}>
              <LogOut className="rtl:rotate-180" aria-hidden /> {t.settings.signOut}
            </Button>
          </Row>
        </Section>

        <Section title={t.legal.settingsTitle} hint={t.legal.settingsHint} testId="legal">
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link href="/privacy" className="font-medium text-accent hover:underline">
              {t.legal.privacyTitle}
            </Link>
            <Link href="/terms" className="font-medium text-accent hover:underline">
              {t.legal.termsTitle}
            </Link>
          </div>
        </Section>

        <DeleteAccountSection />
      </div>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 max-w-md">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
