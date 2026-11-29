'use client';

import { loginSchema } from '@vocab/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { validate } from '@/lib/form';
import { useRedirectIfAuthed } from '@/lib/use-redirect-if-authed';

function LoginForm() {
  const { login } = useAuth();
  const t = useT();
  useRedirectIfAuthed();
  const params = useSearchParams();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = validate(loginSchema, { email: f.get('email'), password: f.get('password') }, t);
    setFormError(null);
    if (!v.data) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      await login(v.data); // redirect happens in useRedirectIfAuthed
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors(t) : {});
      setFormError(errorMessage(err, t));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={t.auth.welcomeBack}
      description={t.auth.signInSubtitle}
      footer={
        <>
          {t.auth.newHere}{' '}
          <Link href="/signup" className="font-medium text-accent hover:underline">
            {t.auth.createAccountLink}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {params.get('reset') === '1' && <Alert tone="success">{t.auth.passwordChanged}</Alert>}
        {params.get('expired') === '1' && <Alert>{t.auth.sessionEnded}</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label={t.auth.email} dir="ltr" name="email" type="email" autoComplete="email" inputMode="email" required autoFocus error={errors.email} />
        <Field
          label={t.auth.password}
          dir="ltr"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={errors.password}
          action={
            <Link href="/forgot-password" className="text-xs font-medium text-accent hover:underline">
              {t.auth.forgotPassword}
            </Link>
          }
        />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {t.auth.signIn}
        </Button>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
