'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './auth';

let cached: Promise<boolean> | null = null;

/** Whether the server's AI assistant is on (AI_PROVIDER isn't `none`). `null` while loading. Fetched once per page load. */
export function useAiEnabled(): boolean | null {
  const { api } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    cached ??= api.request<{ enabled?: boolean }>('/ai/status').then(
      (s) => s.enabled !== false,
      () => {
        cached = null; // retry next time; assume on so a blip doesn't hide the feature
        return true;
      },
    );
    let alive = true;
    void cached.then((v) => alive && setEnabled(v));
    return () => {
      alive = false;
    };
  }, [api]);
  return enabled;
}
