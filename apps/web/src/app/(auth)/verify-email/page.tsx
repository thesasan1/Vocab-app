'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FullPageSpinner } from '@/components/full-page-spinner';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

function Verify() {
  const { api, status, user, setUser } = useAuth();
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'pending' | 'done' | { error: string }>('pending');
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (token.length < 16) return setState({ error: 'This verification link is incomplete or has expired.' });
    api
      .request('/auth/verify-email', { method: 'POST', body: { token }, noRefresh: true })
      .then(() => setState('done'))
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.code === 'ALREADY_VERIFIED') setState('done');
        else setState({ error: errorMessage(err) });
      });
  }, [api, token]);

  useEffect(() => {
    if (state === 'done' && user && !user.emailVerified) setUser({ ...user, emailVerified: true });
  }, [state, user, setUser]);

  if (state === 'pending') return <FullPageSpinner label="Verifying your email" />;
  const next = status === 'authenticated' ? { href: '/dashboard', label: 'Go to dashboard' } : { href: '/login', label: 'Sign in' };
  return (
    <AuthCard title={state === 'done' ? 'Email confirmed' : 'Couldn’t confirm your email'}>
      <div className="space-y-4">
        {state === 'done' ? <Alert tone="success">Thanks! Your email address is confirmed.</Alert> : <Alert tone="error">{state.error}</Alert>}
        <Button asChild size="lg" className="w-full">
          <Link href={next.href}>{next.label}</Link>
        </Button>
        {state !== 'done' && status === 'authenticated' && <p className="text-center text-sm text-muted-foreground">You can send a new link from your dashboard.</p>}
      </div>
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
