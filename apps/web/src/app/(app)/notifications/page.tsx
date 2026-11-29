'use client';

import { Bell, CheckCheck, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { notifyUnreadChanged } from '@/lib/use-unread';
import { cn } from '@/lib/utils';

interface Item {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

/** Only in-app paths are followed (the API stores validated paths; this guards the client too). */
const safeLink = (l: string | null) => (l && l.startsWith('/') && !l.startsWith('//') ? l : null);

export default function NotificationsPage() {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.request<Item[]>('/notifications').then(setItems, (e: unknown) => setError(errorMessage(e, t)));
  }, [api, t]);
  useEffect(load, [load]);

  async function open(n: Item) {
    if (!n.read) {
      setItems((xs) => xs?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
      await api.request(`/notifications/${n.id}/read`, { method: 'POST', body: {} }).catch(() => undefined);
      notifyUnreadChanged();
    }
    const link = safeLink(n.link);
    if (link) router.push(link);
  }

  async function dismiss(n: Item) {
    setItems((xs) => xs?.filter((x) => x.id !== n.id) ?? null);
    await api.request(`/notifications/${n.id}/dismiss`, { method: 'POST', body: {} }).catch(() => load());
    notifyUnreadChanged();
  }

  async function readAll() {
    setItems((xs) => xs?.map((x) => ({ ...x, read: true })) ?? null);
    await api.request('/notifications/read-all', { method: 'POST', body: {} }).catch(() => load());
    notifyUnreadChanged();
  }

  const unread = items?.filter((n) => !n.read).length ?? 0;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t.nav.notifications}
        description={t.inbox.subtitle}
        actions={
          unread > 0 && (
            <Button variant="secondary" size="sm" onClick={readAll}>
              <CheckCheck aria-hidden /> {t.inbox.markAllRead}
            </Button>
          )
        }
      />
      {error ? (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={load}>
            {t.common.tryAgain}
          </Button>
        </div>
      ) : !items ? (
        <div className="space-y-2" aria-busy>
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : items.length === 0 ? (
        <Card className="flex flex-col items-center px-6 py-14 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
            <Bell className="size-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold">{t.inbox.emptyTitle}</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{t.inbox.emptyBody}</p>
          <Button asChild variant="secondary" className="mt-6">
            <Link href="/settings">{t.inbox.openSettings}</Link>
          </Button>
        </Card>
      ) : (
        <ul className="space-y-2" aria-label={t.nav.notifications}>
          {items.map((n) => (
            <li key={n.id}>
              <Card className={cn('flex items-start gap-3 p-4', !n.read && 'border-accent/40 bg-accent-soft/20')}>
                <button type="button" onClick={() => open(n)} className="flex min-w-0 flex-1 items-start gap-3 text-start">
                  <span aria-hidden className={cn('mt-2 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-accent')} />
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {n.title}
                      {!n.read && <span className="sr-only"> ({t.inbox.unread})</span>}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span>
                    <time dateTime={n.createdAt} className="mt-1 block text-xs text-muted-foreground">
                      {fmt.dateTime(n.createdAt)}
                    </time>
                  </span>
                </button>
                <Button variant="ghost" size="icon" aria-label={t.inbox.dismiss} onClick={() => dismiss(n)}>
                  <X aria-hidden />
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
