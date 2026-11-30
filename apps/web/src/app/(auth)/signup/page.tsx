'use client';

import { PASSWORD_MIN, signUpSchema } from '@vocab/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { validate } from '@/lib/form';
import { useRedirectIfAuthed } from '@/lib/use-redirect-if-authed';

function SignUpForm() {
  const { signUp } = useAuth();
  const { t, locale } = useI18n();
  const deleted = useSearchParams().get('deleted') === '1';
  useRedirectIfAuthed();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get('name') ?? '').trim();
    const v = validate(signUpSchema, {
      email: f.get('email'),
      password: f.get('password'),
      ...(name ? { name } : {}),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      interfaceLanguage: locale,
    }, t);
    setFormError(null);
    if (!v.data) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      await signUp(v.data);
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors(t) : {});
      setFormError(errorMessage(err, t));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={t.auth.createTitle}
      description={t.auth.createSubtitle}
      footer={
        <>
          {t.auth.haveAccount}{' '}
          <Link href="/login" className="font-medium text-accent hover:underline">
            {t.auth.signIn}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {deleted && <Alert tone="success">{t.auth.accountDeleted}</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label={t.auth.name} name="name" dir="auto" autoComplete="name" hint={t.common.optional} error={errors.name} autoFocus />
        <Field label={t.auth.email} dir="ltr" name="email" type="email" autoComplete="email" inputMode="email" required error={errors.email} />
        <Field label={t.auth.password} dir="ltr" name="password" type="password" autoComplete="new-password" required hint={t.auth.passwordHint(PASSWORD_MIN)} error={errors.password} />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {t.auth.createAccount}
        </Button>
        <p className="text-center text-sm text-muted-foreground" data-testid="legal-agree">
          {t.legal.agree.before}
          <Link href="/terms" className="font-medium text-accent hover:underline">
            {t.legal.termsTitle}
          </Link>
          {t.legal.agree.and}
          <Link href="/privacy" className="font-medium text-accent hover:underline">
            {t.legal.privacyTitle}
          </Link>
          {t.legal.agree.after}
        </p>
      </form>
    </AuthCard>
  );
}

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUpForm />
    </Suspense>
  );
}
