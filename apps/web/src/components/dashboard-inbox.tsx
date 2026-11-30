'use client';

import { Bell, BellRing } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { usePush } from '@/lib/use-push';
import { notifyUnreadChanged } from '@/lib/use-unread';
import { cn } from '@/lib/utils';

interface Item {
  id: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}
interface Settings {
  dailyStudyTime: string | null;
  notificationsEnabled: boolean;
}

const safeLink = (l: string | null) => (l && l.startsWith('/') && !l.startsWith('//') ? l : null);

/** Dashboard notifications: the latest three, the reminder schedule, and a one-tap push opt-in. */
export function DashboardInbox({ className }: { className?: string }) {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const router = useRouter();
  const push = usePush();
  const [items, setItems] = useState<Item[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);

  const load = useCallback(() => {
    api.request<Item[]>('/notifications').then((xs) => setItems(xs.slice(0, 3)), () => setItems([]));
    api.request<Settings>('/me/settings').then(setSettings, () => setSettings(null));
  }, [api]);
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

  const reminderOn = settings?.notificationsEnabled && settings.dailyStudyTime;
  return (
    <Card className={cn('flex flex-col', className)} data-testid="dashboard-inbox">
      <div className="flex items-center justify-between gap-3 p-5 pb-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Bell className="size-4" aria-hidden /> {t.dashboard.notificationsTitle}
        </h2>
        <Button asChild size="sm" variant="ghost">
          <Link href="/notifications">{t.dashboard.seeAll}</Link>
        </Button>
      </div>
      <div className="flex-1 px-5">
        {!items ? (
          <Skeleton className="h-16" />
        ) : items.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">{t.dashboard.noNotifications}</p>
        ) : (
          <ul className="divide-y">
            {items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className="flex w-full items-start gap-3 py-2.5 text-start hover:text-accent">
                  <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-accent')} />
                  <span className="min-w-0 flex-1">
                    {/* Server text is in the language it was sent in, which may differ from today's UI language. */}
                    {!n.read && <span className="sr-only">{t.inbox.unread}: </span>}
                    <span dir="auto" className={cn('block truncate text-start text-sm', !n.read && 'font-semibold')}>
                      {n.title}
                    </span>
                    <span dir="auto" className="block truncate text-start text-xs text-muted-foreground">
                      {n.body}
                    </span>
                  </span>
                  <time dateTime={n.createdAt} className="shrink-0 text-xs text-muted-foreground">
                    {fmt.dateTime(n.createdAt)}
                  </time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-2 space-y-2 border-t px-5 py-3 text-sm">
        {settings && (
          <p className="flex items-center justify-between gap-2 text-muted-foreground" data-testid="reminder-schedule">
            <span>{reminderOn ? t.dashboard.reminderAt(fmt.clock(settings.dailyStudyTime!)) : t.dashboard.reminderOff}</span>
            <Link href="/settings#reminders" className="font-medium text-accent hover:underline">
              {t.dashboard.changeReminder}
            </Link>
          </p>
        )}
        {reminderOn && push.state === 'off' && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-accent-soft px-3 py-2 text-accent-soft-foreground" data-testid="push-nudge">
            <span className="flex items-center gap-2">
              <BellRing className="size-4" aria-hidden /> {t.dashboard.pushNudge}
            </span>
            <Button size="sm" onClick={() => void push.enable()}>
              {t.dashboard.pushTurnOn}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
