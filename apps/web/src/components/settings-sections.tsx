'use client';

import { CATEGORY_SLUGS, changePasswordSchema, NOTIFICATION_TYPES, PASSWORD_MIN, updateProfileSchema, updateSettingsSchema, type NotificationTypeKey } from '@vocab/shared';
import { Laptop, LogOut, Smartphone, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { SelectField } from '@/components/ui/form-controls';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage, type PublicUser } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { validate } from '@/lib/form';
import { LOCALES, useI18n } from '@/lib/i18n';
import { usePush } from '@/lib/use-push';
import { describeUserAgent } from '@/lib/user-agent';
import { cn } from '@/lib/utils';

export interface UserSettings {
  timezone: string;
  interfaceLanguage: string;
  learningLanguage: string;
  explanationLanguage: string;
  dailyGoal: number;
  defaultCategory: string | null;
  theme: string;
  dailyStudyTime: string | null;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  notificationsEnabled: boolean;
  reminderDays: number[];
  automationLevel: 'assisted' | 'smart' | 'auto';
  autoSaveConfidence: number;
}

interface SessionRow {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

export function Section({ title, hint, children, danger, testId }: { title: string; hint?: ReactNode; children: ReactNode; danger?: boolean; testId?: string }) {
  return (
    <Card className={cn('scroll-mt-28 p-5 sm:p-6 lg:scroll-mt-20', danger && 'border-danger/40')} data-testid={testId} id={testId}>
      <h2 className={cn('font-semibold', danger && 'text-danger')}>{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-5">{children}</div>
    </Card>
  );
}

/* ───────────── Profile ───────────── */

export function ProfileSection() {
  const { api, user, setUser } = useAuth();
  const { t } = useI18n();
  const [error, setError] = useState<string | undefined>();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | { error: string }>('idle');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
    const v = validate(updateProfileSchema, { name: name || null }, t);
    if (!v.data) return setError(v.errors.name);
    setError(undefined);
    setStatus('saving');
    try {
      setUser(await api.request<PublicUser>('/me', { method: 'PATCH', body: v.data }));
      setStatus('saved');
    } catch (err) {
      setStatus({ error: errorMessage(err, t) });
    }
  }

  return (
    <Section title={t.settings.profile} testId="profile">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 px-4 py-3 text-sm">
          <span className="text-muted-foreground">{t.settings.email}</span>
          <span className="flex min-w-0 items-center gap-2">
            <bdi dir="ltr" className="truncate">
              {user?.email}
            </bdi>
            <Badge tone={user?.emailVerified ? 'success' : 'warning'}>{user?.emailVerified ? t.settings.confirmed : t.settings.notConfirmed}</Badge>
          </span>
        </div>
        <Field label={t.settings.name} name="name" dir="auto" autoComplete="name" maxLength={80} defaultValue={user?.name ?? ''} hint={t.settings.nameHint} error={error} onChange={() => status !== 'idle' && setStatus('idle')} />
        {typeof status === 'object' && <Alert tone="error">{status.error}</Alert>}
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" loading={status === 'saving'}>
            {t.settings.saveName}
          </Button>
          {status === 'saved' && (
            <span role="status" className="text-sm text-success">
              {t.settings.saved}
            </span>
          )}
        </div>
      </form>
    </Section>
  );
}

/* ───────────── Learning preferences ───────────── */

function timeZones(current: string): string[] {
  let zones: string[] = [];
  try {
    zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  } catch {
    zones = [];
  }
  return zones.includes(current) ? zones : [current, ...zones];
}

export function PreferencesSection() {
  const { api } = useAuth();
  const { t } = useI18n();
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | { error: string }>('idle');

  const load = useCallback(() => {
    setLoadError(null);
    api.request<UserSettings>('/me/settings').then(setSettings, (e: unknown) => setLoadError(errorMessage(e, t)));
  }, [api, t]);
  useEffect(load, [load]);

  const zones = useMemo(() => (settings ? timeZones(settings.timezone) : []), [settings]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = {
      dailyGoal: Number(f.get('dailyGoal')),
      defaultCategory: (f.get('defaultCategory') as string) || null,
      explanationLanguage: String(f.get('explanationLanguage')),
      timezone: String(f.get('timezone')),
    };
    const v = validate(updateSettingsSchema, body, t);
    if (!v.data) return setErrors(v.errors);
    setErrors({});
    setStatus('saving');
    try {
      setSettings(await api.request<UserSettings>('/me/settings', { method: 'PATCH', body: v.data }));
      setStatus('saved');
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors(t) : {});
      setStatus({ error: errorMessage(err, t) });
    }
  }

  return (
    <Section title={t.settings.preferences} hint={t.settings.preferencesHint} testId="preferences">
      {loadError ? (
        <div className="space-y-3">
          <Alert tone="error">{loadError}</Alert>
          <Button variant="secondary" onClick={load}>
            {t.common.tryAgain}
          </Button>
        </div>
      ) : !settings ? (
        <div className="grid gap-4 sm:grid-cols-2" aria-busy>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate onChange={() => status !== 'idle' && setStatus('idle')} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.settings.dailyGoal} name="dailyGoal" type="number" inputMode="numeric" min={1} max={500} dir="ltr" defaultValue={settings.dailyGoal} hint={t.settings.dailyGoalHint} error={errors.dailyGoal} />
            <SelectField
              label={t.settings.defaultCategory}
              name="defaultCategory"
              defaultValue={settings.defaultCategory ?? ''}
              placeholder={t.settings.lastUsed}
              options={CATEGORY_SLUGS.map((c) => ({ value: c, label: t.categories[c].name }))}
              error={errors.defaultCategory}
            />
            <SelectField
              label={t.settings.explanationLanguage}
              name="explanationLanguage"
              defaultValue={settings.explanationLanguage}
              hint={t.settings.explanationLanguageHint}
              options={LOCALES.map((l) => ({ value: l, label: t.languages[l] ?? l }))}
              placeholder={t.common.notSet}
              error={errors.explanationLanguage}
            />
            <SelectField label={t.settings.timezone} name="timezone" defaultValue={settings.timezone} hint={t.settings.timezoneHint} options={zones.map((z) => ({ value: z, label: z.replace(/_/g, ' ') }))} placeholder={t.common.notSet} error={errors.timezone} dir="ltr" />
          </div>
          {typeof status === 'object' && <Alert tone="error">{status.error}</Alert>}
          <div className="flex items-center gap-3">
            <Button type="submit" loading={status === 'saving'}>
              {t.settings.savePreferences}
            </Button>
            {status === 'saved' && (
              <span role="status" className="text-sm text-success">
                {t.settings.saved}
              </span>
            )}
          </div>
        </form>
      )}
    </Section>
  );
}

/* ───────────── AI automation (D-052) ───────────── */

const THRESHOLDS = [0.7, 0.8, 0.9, 0.95] as const;

export function AutomationSection() {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const a = t.automation;
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [level, setLevel] = useState<UserSettings['automationLevel']>('assisted');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | { error: string }>('idle');

  useEffect(() => {
    api.request<UserSettings>('/me/settings').then((s) => {
      setSettings(s);
      setLevel(s.automationLevel);
    }, (e: unknown) => setStatus({ error: errorMessage(e, t) }));
  }, [api, t]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { automationLevel: level, autoSaveConfidence: Number(f.get('autoSaveConfidence') ?? settings?.autoSaveConfidence ?? 0.9) };
    setStatus('saving');
    try {
      setSettings(await api.request<UserSettings>('/me/settings', { method: 'PATCH', body }));
      setStatus('saved');
    } catch (err) {
      setStatus({ error: errorMessage(err, t) });
    }
  }

  const levels = [
    ['assisted', a.assisted, a.assistedHint],
    ['smart', a.smart, a.smartHint],
    ['auto', a.auto, a.autoHint],
  ] as const;

  return (
    <Section title={a.title} hint={a.hint} testId="automation">
      {!settings ? (
        typeof status === 'object' ? <Alert tone="error">{status.error}</Alert> : <Skeleton className="h-40" />
      ) : (
        <form onSubmit={onSubmit} noValidate onChange={() => status !== 'idle' && setStatus('idle')} className="space-y-5">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{a.level}</legend>
            <div className="space-y-2">
              {levels.map(([value, label, hint]) => (
                <label
                  key={value}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border bg-surface px-4 py-3 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/15',
                    level === value && 'border-accent bg-accent-soft',
                  )}
                >
                  <input type="radio" name="automationLevel" value={value} checked={level === value} onChange={() => setLevel(value)} className="mt-1 accent-[var(--color-accent)]" />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-sm text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {level !== 'assisted' && (
            <SelectField
              label={a.threshold}
              name="autoSaveConfidence"
              hint={a.thresholdHint}
              defaultValue={String(THRESHOLDS.includes(settings.autoSaveConfidence as never) ? settings.autoSaveConfidence : 0.9)}
              options={THRESHOLDS.map((v) => ({ value: String(v), label: fmt.percent(v) }))}
              placeholder={t.common.notSet}
            />
          )}
          {typeof status === 'object' && <Alert tone="error">{status.error}</Alert>}
          <div className="flex items-center gap-3">
            <Button type="submit" loading={status === 'saving'}>
              {a.save}
            </Button>
            {status === 'saved' && (
              <span role="status" className="text-sm text-success">
                {t.settings.saved}
              </span>
            )}
          </div>
        </form>
      )}
    </Section>
  );
}

/* ───────────── Password ───────────── */

export function PasswordSection({ onChanged }: { onChanged: () => void }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | { error: string }>('idle');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const newPassword = String(f.get('newPassword') ?? '');
    if (newPassword && newPassword !== f.get('confirm')) return setErrors({ confirm: t.auth.passwordsDontMatch });
    const v = validate(changePasswordSchema, { currentPassword: f.get('currentPassword'), newPassword }, t);
    if (!v.data) return setErrors(v.errors);
    setErrors({});
    setStatus('saving');
    try {
      await api.request('/me/password', { method: 'POST', body: v.data });
      form.reset();
      setStatus('saved');
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') {
        setErrors({ currentPassword: t.settings.wrongPassword });
        setStatus('idle');
      } else setStatus({ error: errorMessage(err, t) });
    }
  }

  return (
    <Section title={t.settings.security} testId="password">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {status === 'saved' && <Alert tone="success">{t.settings.passwordChanged}</Alert>}
        {typeof status === 'object' && <Alert tone="error">{status.error}</Alert>}
        <Field label={t.settings.currentPassword} name="currentPassword" type="password" dir="ltr" autoComplete="current-password" error={errors.currentPassword} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.auth.newPassword} name="newPassword" type="password" dir="ltr" autoComplete="new-password" hint={t.auth.passwordHint(PASSWORD_MIN)} error={errors.newPassword} />
          <Field label={t.auth.confirmPassword} name="confirm" type="password" dir="ltr" autoComplete="new-password" error={errors.confirm} />
        </div>
        <Button type="submit" variant="secondary" loading={status === 'saving'}>
          {t.settings.changePassword}
        </Button>
      </form>
    </Section>
  );
}

/* ───────────── Devices ───────────── */

export function DevicesSection({ reloadKey }: { reloadKey: number }) {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.request<SessionRow[]>('/me/sessions').then(setRows, (e: unknown) => setError(errorMessage(e, t)));
  }, [api, t]);
  useEffect(load, [load, reloadKey]);

  async function revoke(ids: string[], key: string) {
    setBusy(key);
    setError(null);
    try {
      for (const id of ids) await api.request(`/me/sessions/${id}`, { method: 'DELETE' });
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(null);
      load();
    }
  }

  const others = rows?.filter((r) => !r.current) ?? [];
  return (
    <Section title={t.settings.devices} hint={t.settings.devicesHint} testId="devices">
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}
      {!rows ? (
        <div className="space-y-2" aria-busy>
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : (
        <>
          <ul className="divide-y rounded-xl border" aria-label={t.settings.devices}>
            {[...rows].sort((a, b) => Number(b.current) - Number(a.current)).map((s) => {
              const d = describeUserAgent(s.userAgent);
              const mobile = d && ['iPhone', 'Android', 'iPad'].includes(d.os);
              const Icon = mobile ? Smartphone : Laptop;
              return (
                <li key={s.id} className="flex items-center gap-3 px-4 py-3">
                  <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span>{d ? t.settings.deviceOn(d.browser, d.os) : t.settings.unknownDevice}</span>
                      {s.current && <Badge tone="accent">{t.settings.thisDevice}</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">{t.settings.lastActive(fmt.dateTime(s.lastUsedAt))}</p>
                  </div>
                  {!s.current && (
                    <Button size="sm" variant="ghost" onClick={() => revoke([s.id], s.id)} loading={busy === s.id} disabled={busy !== null}>
                      {t.settings.signOutDevice}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {others.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t.settings.noOtherDevices}</p>
          ) : (
            others.length > 1 && (
              <Button variant="secondary" className="mt-4" onClick={() => revoke(others.map((o) => o.id), 'all')} loading={busy === 'all'} disabled={busy !== null}>
                <LogOut className="rtl:rotate-180" aria-hidden /> {t.settings.signOutOthers}
              </Button>
            )
          )}
        </>
      )}
    </Section>
  );
}

/* ───────────── Delete account ───────────── */

export function DeleteAccountSection() {
  const { api } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get('password') ?? '');
    const confirm = String(f.get('confirm') ?? '').trim();
    const next: Record<string, string> = {};
    if (!password) next.password = t.errors.field.required;
    if (confirm !== 'DELETE') next.confirm = t.settings.deleteMismatch;
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await api.request('/me', { method: 'DELETE', body: { password, confirm: 'DELETE' } });
      // The server already ended every session and cleared the cookie; a full reload drops all in-memory state.
      api.setAccessToken(null);
      window.location.replace('/signup?deleted=1');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') setErrors({ password: t.settings.wrongPassword });
      else setFormError(errorMessage(err, t));
      setBusy(false);
    }
  }

  return (
    <Section title={t.settings.dangerZone} hint={t.settings.dangerHint} danger testId="delete-account">
      {!open ? (
        <Button variant="danger" onClick={() => setOpen(true)}>
          <Trash2 aria-hidden /> {t.settings.deleteAccount}
        </Button>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-xl border border-danger/40 bg-danger-soft/40 p-4" aria-labelledby="delete-title">
          <div>
            <h3 id="delete-title" className="font-semibold">
              {t.settings.deleteTitle}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">{t.settings.deleteBody}</p>
          </div>
          {formError && <Alert tone="error">{formError}</Alert>}
          <Field label={t.auth.password} name="password" type="password" dir="ltr" autoComplete="current-password" autoFocus error={errors.password} />
          <Field label={t.settings.deleteTypeLabel} name="confirm" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} error={errors.confirm} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" loading={busy}>
              {t.settings.deleteConfirm}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              {t.common.cancel}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

/* ───────────── Reminders ───────────── */

export function RemindersSection() {
  const { api } = useAuth();
  const { t, fmt, locale } = useI18n();
  const [s, setS] = useState<UserSettings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | { error: string }>('idle');

  useEffect(() => {
    api.request<UserSettings>('/me/settings').then(setS, (e: unknown) => setStatus({ error: errorMessage(e, t) }));
  }, [api, t]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => (String(f.get(k) ?? '') || null);
    const quietHoursStart = v('quietHoursStart');
    const quietHoursEnd = v('quietHoursEnd');
    if (!!quietHoursStart !== !!quietHoursEnd) return setErrors({ quietHoursEnd: t.settings.quietBoth });
    const reminderDays = f.getAll('reminderDays').map(Number).sort((a, b) => a - b);
    const body = { notificationsEnabled: f.get('notificationsEnabled') === 'on', dailyStudyTime: v('dailyStudyTime'), quietHoursStart, quietHoursEnd, reminderDays };
    const r = validate(updateSettingsSchema, body, t);
    if (!r.data) return setErrors(r.errors);
    setErrors({});
    setStatus('saving');
    try {
      setS(await api.request<UserSettings>('/me/settings', { method: 'PATCH', body: r.data }));
      setStatus('saved');
    } catch (err) {
      setStatus({ error: errorMessage(err, t) });
    }
  }

  return (
    <Section title={t.settings.reminders} hint={t.settings.remindersHint} testId="reminders">
      {!s ? (
        typeof status === 'object' ? <Alert tone="error">{status.error}</Alert> : <Skeleton className="h-24" />
      ) : (
        <form onSubmit={onSubmit} noValidate onChange={() => status !== 'idle' && setStatus('idle')} className="space-y-4">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border bg-surface-2/50 px-4 py-3 text-sm font-medium">
            {t.settings.remindersOn}
            <input type="checkbox" name="notificationsEnabled" defaultChecked={s.notificationsEnabled} className="switch" />
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t.settings.reminderTime} name="dailyStudyTime" type="time" dir="ltr" defaultValue={s.dailyStudyTime ?? ''} error={errors.dailyStudyTime} />
            <Field label={t.settings.quietStart} name="quietHoursStart" type="time" dir="ltr" defaultValue={s.quietHoursStart ?? ''} error={errors.quietHoursStart} />
            <Field label={t.settings.quietEnd} name="quietHoursEnd" type="time" dir="ltr" defaultValue={s.quietHoursEnd ?? ''} error={errors.quietHoursEnd} />
          </div>
          <p className="text-xs text-muted-foreground">{t.settings.quietHint}</p>
          <fieldset data-testid="reminder-days">
            <legend className="text-sm font-medium">{t.settings.reminderDays}</legend>
            <p className="text-sm text-muted-foreground">{t.settings.reminderDaysHint}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(locale === 'fa' ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]).map((d) => (
                <label key={d} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--ring)]">
                  <input type="checkbox" name="reminderDays" value={d} defaultChecked={s.reminderDays.includes(d)} className="size-4 accent-[var(--accent)]" />
                  {fmt.weekday(d)}
                </label>
              ))}
            </div>
          </fieldset>
          <PushControl />
          {typeof status === 'object' && <Alert tone="error">{status.error}</Alert>}
          <div className="flex items-center gap-3">
            <Button type="submit" variant="secondary" loading={status === 'saving'}>
              {t.settings.saveReminders}
            </Button>
            {status === 'saved' && (
              <span role="status" className="text-sm text-success">
                {t.settings.saved}
              </span>
            )}
          </div>
        </form>
      )}
    </Section>
  );
}

/* ───────────── Notification types ───────────── */

interface TypePrefs {
  type: NotificationTypeKey;
  inApp: boolean;
  push: boolean;
  email: boolean;
}

interface PrefsResponse {
  types: TypePrefs[];
  emailAvailable: boolean;
  pushAvailable: boolean;
}

const CHANNELS = ['inApp', 'push', 'email'] as const;

export function NotificationTypesSection() {
  const { api } = useAuth();
  const { t } = useI18n();
  const [prefs, setPrefs] = useState<PrefsResponse | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | { error: string }>('idle');

  useEffect(() => {
    api.request<PrefsResponse>('/notifications/preferences').then(setPrefs, (e: unknown) => setStatus({ error: errorMessage(e, t) }));
  }, [api, t]);

  function toggle(type: NotificationTypeKey, channel: (typeof CHANNELS)[number], on: boolean) {
    setStatus('idle');
    setPrefs((p) => p && { ...p, types: p.types.map((x) => (x.type === type ? { ...x, [channel]: on } : x)) });
  }

  async function save() {
    if (!prefs) return;
    setStatus('saving');
    try {
      setPrefs(await api.request<PrefsResponse>('/notifications/preferences', { method: 'PATCH', body: { types: prefs.types } }));
      setStatus('saved');
    } catch (err) {
      setStatus({ error: errorMessage(err, t) });
    }
  }

  const channelLabel = { inApp: t.settings.channelInApp, push: t.settings.channelPush, email: t.settings.channelEmail };
  const ordered = prefs ? NOTIFICATION_TYPES.map((k) => prefs.types.find((x) => x.type === k)).filter((x): x is TypePrefs => !!x) : [];

  return (
    <Section title={t.settings.notifTypes} hint={t.settings.notifTypesHint} testId="notifications">
      {!prefs ? (
        typeof status === 'object' ? <Alert tone="error">{status.error}</Alert> : <Skeleton className="h-48" />
      ) : (
        <div className="space-y-4">
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[20rem] text-sm">
              <caption className="sr-only">{t.settings.notifTypes}</caption>
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="px-1 py-2 text-start font-medium">
                    {t.settings.notifType}
                  </th>
                  {CHANNELS.map((c) => (
                    <th key={c} scope="col" className="w-16 px-1 py-2 text-center font-medium">
                      {channelLabel[c]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ordered.map((row) => (
                  <tr key={row.type} className="border-b last:border-0" data-testid={`notif-${row.type}`}>
                    <th scope="row" className="px-1 py-3 text-start align-top font-normal">
                      <span className="block font-medium">{t.settings.notifTypeNames[row.type].label}</span>
                      <span className="block text-muted-foreground">{t.settings.notifTypeNames[row.type].hint}</span>
                    </th>
                    {CHANNELS.map((c) => (
                      <td key={c} className="px-1 py-3 text-center align-top">
                        <input
                          type="checkbox"
                          checked={row[c]}
                          disabled={c === 'email' && !prefs.emailAvailable && !row.email}
                          onChange={(e) => toggle(row.type, c, e.target.checked)}
                          aria-label={`${t.settings.notifTypeNames[row.type].label}: ${channelLabel[c]}`}
                          className="switch align-middle"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!prefs.emailAvailable && <p className="text-xs text-muted-foreground">{t.settings.emailNeedsVerify}</p>}
          {!prefs.pushAvailable && <p className="text-xs text-muted-foreground">{t.settings.pushNotConfigured}</p>}
          {typeof status === 'object' && <Alert tone="error">{status.error}</Alert>}
          <div className="flex items-center gap-3">
            <Button type="button" variant="secondary" onClick={save} loading={status === 'saving'}>
              {t.settings.saveTypes}
            </Button>
            {status === 'saved' && (
              <span role="status" className="text-sm text-success">
                {t.settings.saved}
              </span>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}

function PushControl() {
  const { t } = useI18n();
  const { state, enable, disable, test } = usePush();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      if (ok) setNote({ tone: 'success', text: ok });
    } catch (e) {
      setNote({ tone: 'error', text: errorMessage(e, t) });
    } finally {
      setBusy(false);
    }
  };

  const hint =
    state === 'unsupported' ? t.settings.pushUnsupported : state === 'not-configured' ? t.settings.pushNotConfigured : state === 'denied' ? t.settings.pushDenied : state === 'on' ? t.settings.pushEnabled : t.settings.pushHint;

  return (
    <div className="rounded-xl border bg-surface-2/50 p-4" data-testid="push">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-md">
          <p className="text-sm font-medium">{t.settings.push}</p>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
        <div className="flex gap-2">
          {state === 'off' && (
            <Button type="button" size="sm" onClick={() => run(enable)} loading={busy}>
              {t.settings.pushOn}
            </Button>
          )}
          {state === 'on' && (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => run(test, t.settings.pushTestSent)} disabled={busy}>
                {t.settings.pushTest}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => run(disable)} disabled={busy}>
                {t.settings.pushOff}
              </Button>
            </>
          )}
        </div>
      </div>
      {note && (
        <Alert tone={note.tone} className="mt-3">
          {note.text}
        </Alert>
      )}
    </div>
  );
}
