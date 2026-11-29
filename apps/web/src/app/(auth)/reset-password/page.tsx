'use client';

import { PASSWORD_MIN, resetPasswordSchema } from '@vocab/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { validate } from '@/lib/form';

function ResetForm() {
  const { api } = useAuth();
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token.length < 16) {
    return (
      <AuthCard title="Link not valid" description="This reset link is incomplete or has expired.">
        <Button asChild className="w-full" size="lg">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </AuthCard>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get('password') ?? '');
    if (password !== f.get('confirm')) return setErrors({ confirm: 'Passwords don’t match' });
    const v = validate(resetPasswordSchema, { token, password });
    setFormError(null);
    if (!v.data) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      await api.request('/auth/reset-password', { method: 'POST', body: v.data, noRefresh: true });
      router.replace('/login?reset=1');
    } catch (err) {
      setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Choose a new password" description="You’ll be signed out on your other devices.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="New password" name="password" type="password" autoComplete="new-password" required autoFocus hint={`At least ${PASSWORD_MIN} characters.`} error={errors.password} />
        <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" required error={errors.confirm} />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Update password
        </Button>
      </form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
