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
import { validate } from '@/lib/form';
import { useRedirectIfAuthed } from '@/lib/use-redirect-if-authed';

function LoginForm() {
  const { login } = useAuth();
  useRedirectIfAuthed();
  const params = useSearchParams();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = validate(loginSchema, { email: f.get('email'), password: f.get('password') });
    setFormError(null);
    if (!v.data) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      await login(v.data); // redirect happens in useRedirectIfAuthed
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors() : {});
      setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to continue your daily review."
      footer={
        <>
          New to Vocab?{' '}
          <Link href="/signup" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {params.get('reset') === '1' && <Alert tone="success">Your password was changed. Sign in with the new one.</Alert>}
        {params.get('expired') === '1' && <Alert>Your session ended. Please sign in again.</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required autoFocus error={errors.email} />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={errors.password}
          action={
            <Link href="/forgot-password" className="text-xs font-medium text-accent hover:underline">
              Forgot password?
            </Link>
          }
        />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Sign in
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
