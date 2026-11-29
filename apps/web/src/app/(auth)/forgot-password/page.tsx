'use client';

import { forgotPasswordSchema } from '@vocab/shared';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { validate } from '@/lib/form';

export default function ForgotPasswordPage() {
  const { api } = useAuth();
  const t = useT();
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = validate(forgotPasswordSchema, { email: new FormData(e.currentTarget).get('email') }, t);
    setFormError(null);
    if (!v.data) return setError(v.errors.email);
    setError(undefined);
    setBusy(true);
    try {
      await api.request('/auth/forgot-password', { method: 'POST', body: v.data, noRefresh: true });
      setSent(true);
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={t.auth.resetTitle}
      description={t.auth.resetSubtitle}
      footer={
        <Link href="/login" className="font-medium text-accent hover:underline">
          {t.auth.backToSignIn}
        </Link>
      }
    >
      {sent ? (
        <Alert tone="success">{t.auth.resetSent}</Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Field label={t.auth.email} dir="ltr" name="email" type="email" autoComplete="email" inputMode="email" required autoFocus error={error} />
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {t.auth.sendResetLink}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
