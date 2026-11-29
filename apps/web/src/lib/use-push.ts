'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './auth';

export type PushState = 'loading' | 'unsupported' | 'not-configured' | 'denied' | 'off' | 'on';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** This device's push subscription, synced with the API. */
export function usePush() {
  const { api } = useAuth();
  const [state, setState] = useState<PushState>('loading');
  const [publicKey, setPublicKey] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return setState('unsupported');
      const cfg = await api.request<{ enabled: boolean; publicKey: string | null }>('/push/config').catch(() => null);
      if (!alive) return;
      if (!cfg?.enabled || !cfg.publicKey) return setState('not-configured');
      setPublicKey(cfg.publicKey);
      if (Notification.permission === 'denied') return setState('denied');
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (alive) setState(sub ? 'on' : 'off');
    })();
    return () => {
      alive = false;
    };
  }, [api]);

  const enable = useCallback(async () => {
    if (!publicKey) return;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return setState(permission === 'denied' ? 'denied' : 'off');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource });
    await api.request('/push/subscriptions', { method: 'POST', body: sub.toJSON() });
    setState('on');
  }, [api, publicKey]);

  const disable = useCallback(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api.request('/push/subscriptions', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => undefined);
      await sub.unsubscribe();
    }
    setState('off');
  }, [api]);

  const test = useCallback(() => api.request<{ sent: number }>('/push/test', { method: 'POST', body: {} }), [api]);

  return { state, enable, disable, test };
}
