'use client';

import { useEffect } from 'react';
import { useI18n } from '@/lib/i18n';

/** Registers the service worker in production builds (never in dev, where it would cache stale code). */
export function ServiceWorker() {
  const { locale } = useI18n();
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  // Keep the cached offline page in the current interface language.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: 'refresh-offline' })).catch(() => undefined);
  }, [locale]);
  return null;
}
