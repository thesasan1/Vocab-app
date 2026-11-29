'use client';

import type { LoginInput, SignUpInput } from '@vocab/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiClient, type PublicUser, type SessionResponse } from './api';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthState {
  status: Status;
  user: PublicUser | null;
  api: ApiClient;
  login(input: LoginInput): Promise<void>;
  signUp(input: SignUpInput): Promise<void>;
  logout(): Promise<void>;
  setUser(user: PublicUser): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<PublicUser | null>(null);
  const lost = useRef<() => void>(() => undefined);
  const api = useMemo(() => new ApiClient({ onSessionLost: () => lost.current() }), []);

  lost.current = () => {
    setUser(null);
    setStatus('anonymous');
  };

  const accept = useCallback(
    (s: SessionResponse) => {
      api.setAccessToken(s.accessToken);
      setUser(s.user);
      setStatus('authenticated');
    },
    [api],
  );

  // Restore the session from the refresh cookie on load.
  useEffect(() => {
    let cancelled = false;
    api
      .refresh()
      .then((s) => {
        if (cancelled) return;
        if (s) accept(s);
        else setStatus('anonymous');
      })
      .catch(() => !cancelled && setStatus('anonymous'));
    return () => {
      cancelled = true;
    };
  }, [api, accept]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      api,
      setUser,
      async login(input) {
        accept(await api.request<SessionResponse>('/auth/login', { method: 'POST', body: input, noRefresh: true }));
      },
      async signUp(input) {
        accept(await api.request<SessionResponse>('/auth/register', { method: 'POST', body: input, noRefresh: true }));
      },
      async logout() {
        try {
          await api.request('/auth/logout', { method: 'POST', body: {}, noRefresh: true });
        } finally {
          api.setAccessToken(null);
          setUser(null);
          setStatus('anonymous');
        }
      },
    }),
    [status, user, api, accept],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
