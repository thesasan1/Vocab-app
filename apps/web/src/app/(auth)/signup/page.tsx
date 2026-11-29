'use client';

import { PASSWORD_MIN, signUpSchema } from '@vocab/shared';
import Link from 'next/link';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { validate } from '@/lib/form';
import { useRedirectIfAuthed } from '@/lib/use-redirect-if-authed';

function SignUpForm() {
  const { signUp } = useAuth();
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
    });
    setFormError(null);
    if (!v.data) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      await signUp(v.data);
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors() : {});
      setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Create your account"
      description="Build a vocabulary you can actually use."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="Name" name="name" autoComplete="name" hint="Optional" error={errors.name} autoFocus />
        <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required error={errors.email} />
        <Field label="Password" name="password" type="password" autoComplete="new-password" required hint={`At least ${PASSWORD_MIN} characters.`} error={errors.password} />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Create account
        </Button>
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
