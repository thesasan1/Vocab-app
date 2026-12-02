'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import type { TodayQueue } from './review';

const DUE_CHANGED = 'vocab:due-changed';

/** Tell the Review tab badge that answers changed the due count (it refetches). */
export function notifyDueChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DUE_CHANGED));
}

/** Reviews due today, for the Review tab badge. Refetched on route changes (via `refreshKey`), after answers, and every 5 minutes. */
export function useDueCount(refreshKey?: string): number {
  const { api, status } = useAuth();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (status !== 'authenticated') return;
    let alive = true;
    const load = () => api.request<TodayQueue>('/reviews/today').then((q) => alive && setCount(q.counts.total), () => undefined);
    void load();
    const timer = setInterval(load, 300_000);
    const onChange = () => void load();
    window.addEventListener(DUE_CHANGED, onChange);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener(DUE_CHANGED, onChange);
    };
  }, [api, status, refreshKey]);
  return count;
}
