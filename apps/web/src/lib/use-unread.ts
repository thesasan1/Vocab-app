'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './auth';

const EVENT = 'vocab:unread-changed';

/** Tell badges to refetch (after reading or dismissing). */
export function notifyUnreadChanged() {
  window.dispatchEvent(new Event(EVENT));
}

/** Unread notification count: on mount, on route changes (via `key`), every 2 minutes, and on demand. */
export function useUnreadCount(refreshKey?: string): number {
  const { api, status } = useAuth();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (status !== 'authenticated') return;
    let alive = true;
    const load = () => api.request<{ count: number }>('/notifications/unread-count').then((r) => alive && setCount(r.count), () => undefined);
    void load();
    const timer = setInterval(load, 120_000);
    window.addEventListener(EVENT, load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener(EVENT, load);
    };
  }, [api, status, refreshKey]);
  return count;
}
