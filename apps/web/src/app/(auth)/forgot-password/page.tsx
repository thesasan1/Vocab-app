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
import { validate } from '@/lib/form';

export default function ForgotPasswordPage() {
  const { api } = useAuth();
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = validate(forgotPasswordSchema, { email: new FormData(e.currentTarget).get('email') });
    setFormError(null);
    if (!v.data) return setError(v.errors.email);
    setError(undefined);
    setBusy(true);
    try {
      await api.request('/auth/forgot-password', { method: 'POST', body: v.data, noRefresh: true });
      setSent(true);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Reset your password"
      description="We’ll email you a link to choose a new one."
      footer={
        <Link href="/login" className="font-medium text-accent hover:underline">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <Alert tone="success">If an account exists for that email, a reset link is on its way. It’s valid for one hour.</Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required autoFocus error={error} />
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
