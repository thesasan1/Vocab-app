'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import type { TodayQueue } from './review';

/** Reviews due today, for the Review tab badge. Refetched on route changes (via `refreshKey`) and every 5 minutes. */
export function useDueCount(refreshKey?: string): number {
  const { api, status } = useAuth();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (status !== 'authenticated') return;
    let alive = true;
    const load = () => api.request<TodayQueue>('/reviews/today').then((q) => alive && setCount(q.counts.total), () => undefined);
    void load();
    const timer = setInterval(load, 300_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [api, status, refreshKey]);
  return count;
}
