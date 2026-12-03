'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { AssistantChat } from '@/components/assistant/assistant-chat';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Conversation = { id: string; title: string; updatedAt: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The learning assistant, full screen, with recent conversations (D-059). */
function AssistantPage() {
  const { api } = useAuth();
  const { t, fmt } = useI18n();
  const a = t.assistant;
  const router = useRouter();
  const params = useSearchParams();
  const fromUrl = params.get('c');
  const [conversationId, setConversationId] = useState<string | null>(fromUrl && UUID.test(fromUrl) ? fromUrl : null);
  const [chats, setChats] = useState<Conversation[] | null>(null);
  // A new key only when the learner switches chats, not when a new chat gets its id.
  const [chatKey, setChatKey] = useState(0);

  const load = useCallback(() => {
    api.request<{ items: Conversation[] }>('/assistant/conversations').then((r) => setChats(r.items), () => setChats([]));
  }, [api]);
  useEffect(load, [load]);

  function select(id: string | null, switching = true) {
    setConversationId(id);
    if (switching) setChatKey((k) => k + 1);
    router.replace(id ? `/assistant?c=${id}` : '/assistant', { scroll: false });
  }

  async function remove(id: string) {
    await api.request(`/assistant/conversations/${id}`, { method: 'DELETE' }).catch(() => undefined);
    if (id === conversationId) select(null);
    load();
  }

  return (
    <>
      <PageHeader
        title={t.nav.assistant}
        description={a.subtitle}
        actions={
          <Button variant="secondary" onClick={() => select(null)}>
            <Plus aria-hidden /> {a.newChat}
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        <Card className="flex h-[calc(100dvh-17rem)] min-h-[420px] flex-col p-4 sm:p-5 lg:h-[calc(100dvh-12rem)]">
          <AssistantChat
            key={chatKey}
            conversationId={conversationId}
            onConversation={(id) => {
              select(id, false);
              load();
            }}
          />
        </Card>
        <section aria-labelledby="recent-chats">
          <h2 id="recent-chats" className="mb-2 text-sm font-semibold text-muted-foreground">
            {a.recent}
          </h2>
          {chats && chats.length === 0 && <p className="text-sm text-muted-foreground">{a.noChats}</p>}
          <ul className="space-y-1">
            {chats?.map((c) => (
              <li key={c.id} className={cn('group flex items-center gap-1 rounded-xl', c.id === conversationId && 'bg-accent-soft')}>
                <button type="button" onClick={() => select(c.id)} aria-current={c.id === conversationId ? 'true' : undefined} className="min-w-0 flex-1 rounded-xl px-3 py-2 text-start hover:bg-surface-2">
                  <span className="block truncate text-sm text-foreground" dir="auto">
                    {c.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">{fmt.dateTime(c.updatedAt)}</span>
                </button>
                <Button variant="ghost" size="icon" aria-label={`${a.deleteChat}: ${c.title}`} onClick={() => void remove(c.id)}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <AssistantPage />
    </Suspense>
  );
}
