'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from './auth';
import { safeNext } from './utils';

export function useRedirectIfAuthed() {
  const { status } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  useEffect(() => {
    if (status === 'authenticated') router.replace(safeNext(params.get('next')));
  }, [status, router, params]);
  return status;
}
