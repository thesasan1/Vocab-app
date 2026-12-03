'use client';

import type { AssistantContext } from '@vocab/shared';
import { ArrowUp, Check, Layers, MapPin, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { linkHref, type ActionCard, type Card, type ChatMessage, type SendResponse } from '@/lib/assistant';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * The learning assistant's conversation (D-059), used full screen on /assistant and in the
 * panel every app page can open. Results, links and proposed changes are cards the server
 * built from real data; a change runs only when the learner confirms its card.
 */
export function AssistantChat({
  conversationId,
  onConversation,
  context,
  compact,
}: {
  conversationId: string | null;
  onConversation?: (id: string) => void;
  context?: AssistantContext;
  compact?: boolean;
}) {
  const { api } = useAuth();
  const { t, locale } = useI18n();
  const a = t.assistant;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mock, setMock] = useState(false);
  const loadedFor = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!conversationId) {
      if (loadedFor.current !== null) setMessages([]);
      loadedFor.current = null;
      return;
    }
    if (loadedFor.current === conversationId) return;
    loadedFor.current = conversationId;
    api.request<{ messages: ChatMessage[] }>(`/assistant/conversations/${conversationId}`).then(
      (r) => setMessages(r.messages),
      (e) => setError(errorMessage(e, t)),
    );
  }, [api, conversationId, t]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, busy]);

  const onPage = Boolean(context?.entryId || context?.collectionId);

  async function send(message: string) {
    const m = message.trim();
    if (!m || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.request<SendResponse>('/assistant/messages', {
        method: 'POST',
        body: { message: m, language: locale, ...(conversationId ? { conversationId } : {}), ...(context ? { context } : {}) },
      });
      setMock(r.mock);
      setMessages((prev) => [...prev, ...r.messages]);
      setText('');
      if (r.conversation.id !== conversationId) {
        loadedFor.current = r.conversation.id;
        onConversation?.(r.conversation.id);
      }
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(text);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(text);
    }
  }

  function updateAction(updated: ActionCard) {
    setMessages((prev) => prev.map((m) => ({ ...m, cards: m.cards.map((c) => (c.type === 'action' && c.actionId === updated.actionId ? { ...c, ...updated } : c)) })));
  }

  return (
    <div className={cn('flex min-h-0 flex-col', compact ? 'h-[min(70dvh,560px)]' : 'min-h-[60dvh]')}>
      <div role="log" aria-label={a.dialogTitle} className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-2">
        {messages.length === 0 && !busy && (
          <div className="py-2">
            <p className="text-sm font-medium text-muted-foreground">{a.tryThese}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {a.examples.map((ex) => (
                <li key={ex}>
                  <button type="button" onClick={() => void send(ex)} dir="auto" className="rounded-full border bg-surface px-3 py-1.5 text-start text-sm text-foreground transition-colors hover:bg-surface-2">
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {messages.map((m) => (
          <Message key={m.id} message={m} onAction={updateAction} />
        ))}
        {busy && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Sparkles className="size-4 animate-pulse" aria-hidden /> {a.thinking}
          </p>
        )}
        <div ref={endRef} />
      </div>

      {error && <Alert tone="error" className="mb-2">{error}</Alert>}

      <form onSubmit={onSubmit} className="mt-2 border-t pt-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {onPage && (
            <Badge tone="accent">
              <MapPin className="size-3" aria-hidden /> <span title={a.onPageHint}>{a.onPage}</span>
            </Badge>
          )}
          {mock && <Badge tone="warning">{a.mock}</Badge>}
        </div>
        <div className="flex items-end gap-2">
          <label htmlFor="assistant-input" className="sr-only">
            {a.inputLabel}
          </label>
          <textarea
            id="assistant-input"
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            rows={compact ? 1 : 2}
            maxLength={2000}
            dir="auto"
            placeholder={a.placeholder}
            className="max-h-40 min-h-10 flex-1 resize-y rounded-xl border bg-surface px-3 py-2 text-[15px] text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <Button type="submit" size="icon" loading={busy} disabled={!text.trim()} aria-label={a.send}>
            {!busy && <ArrowUp aria-hidden />}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Message({ message, onAction }: { message: ChatMessage; onAction: (c: ActionCard) => void }) {
  const { t } = useI18n();
  const mine = message.role === 'user';
  return (
    <div className={cn('flex flex-col gap-2', mine ? 'items-end' : 'items-start')}>
      <p className="sr-only">{mine ? t.assistant.you : t.assistant.bot}:</p>
      <div dir="auto" className={cn('max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed', mine ? 'bg-accent-soft text-foreground' : 'border bg-surface text-foreground')}>
        {message.content}
      </div>
      {message.cards.length > 0 && (
        <div className="w-full max-w-[94%] space-y-2">
          {message.cards.map((c, i) => (
            <CardView key={c.type === 'action' ? c.actionId : `${c.type}-${i}`} card={c} onAction={onAction} />
          ))}
        </div>
      )}
    </div>
  );
}

function CardView({ card, onAction }: { card: Card; onAction: (c: ActionCard) => void }) {
  const { t, fmt } = useI18n();
  const a = t.assistant;
  const box = 'rounded-2xl border bg-surface p-3.5 text-sm';
  switch (card.type) {
    case 'entries':
      return (
        <div className={box}>
          <p className="font-medium text-muted-foreground">
            {card.title && (
              <>
                <bdi>{card.title}</bdi>
                {' · '}
              </>
            )}
            {a.found(card.total)}
          </p>
          {card.items.length > 0 && (
            <ul className="mt-2 divide-y">
              {card.items.map((e) => (
                <li key={e.id} className="py-2">
                  <Link href={`/notebook/${e.id}`} className="font-medium text-foreground underline-offset-4 hover:underline" dir="auto">
                    {e.term}
                  </Link>
                  <span className="ms-2 text-xs text-muted-foreground">{t.categories[e.category as keyof typeof t.categories]?.short ?? e.category}</span>
                  {e.meaning && (
                    <p className="mt-0.5 text-muted-foreground" dir="auto">
                      {e.meaning}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {card.total > card.items.length && <p className="mt-1 text-xs text-muted-foreground">{a.more(card.total - card.items.length)}</p>}
        </div>
      );
    case 'difficult':
      return (
        <div className={box}>
          {card.items.length === 0 ? (
            <p className="text-muted-foreground">{a.noDifficult}</p>
          ) : (
            <ul className="divide-y">
              {card.items.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <Link href={`/notebook/${e.id}`} className="font-medium text-foreground underline-offset-4 hover:underline" dir="auto">
                    {e.term}
                  </Link>
                  <span className="text-xs text-muted-foreground">{a.difficult(e.forgotten, e.difficult)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    case 'collections':
      return (
        <div className={box}>
          <p className="flex items-center gap-1.5 font-medium text-muted-foreground">
            <Layers className="size-4" aria-hidden /> {a.collections} · {a.found(card.items.length)}
          </p>
          <ul className="mt-2 space-y-1.5">
            {card.items.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-2">
                <Link href={`/collections/${c.id}`} className="text-foreground underline-offset-4 hover:underline" dir="auto">
                  {c.path}
                </Link>
                <span className="text-xs tabular-nums text-muted-foreground">{fmt.num(c.entryCount)}</span>
              </li>
            ))}
          </ul>
        </div>
      );
    case 'summary':
      return (
        <dl className={cn(box, 'grid grid-cols-2 gap-3 sm:grid-cols-3')}>
          {(
            [
              [a.summary.streak, fmt.num(card.streak)],
              [a.summary.total, fmt.num(card.total)],
              [a.summary.due, fmt.num(card.dueToday)],
              [a.summary.reviews, fmt.num(card.reviews30)],
              [a.summary.recall, card.retention30 === null ? '—' : `${fmt.num(card.retention30)}%`],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      );
    case 'link':
      return (
        <Button asChild variant="secondary" size="sm">
          <Link href={linkHref(card)}>
            {card.kind === 'review' ? a.startReview : a.startPractice}
            {card.collectionName && <span dir="auto">· {a.inScope(card.collectionName)}</span>}
            {card.focus && <span>· {t.scope[card.focus as 'overdue' | 'difficult' | 'archive']}</span>}
          </Link>
        </Button>
      );
    case 'action':
      return <ActionView card={card} onChange={onAction} />;
  }
}

function ActionView({ card, onChange }: { card: ActionCard; onChange: (c: ActionCard) => void }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const a = t.assistant;
  const [busy, setBusy] = useState<'confirm' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(kind: 'confirm' | 'cancel') {
    setBusy(kind);
    setError(null);
    try {
      onChange(await api.request<ActionCard>(`/assistant/actions/${card.actionId}/${kind}`, { method: 'POST', body: {} }));
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  }

  const tone = card.status === 'executed' ? 'success' : card.status === 'failed' ? 'danger' : card.status === 'cancelled' ? 'muted' : 'accent';
  const entryId = card.result && typeof card.result.entryId === 'string' ? card.result.entryId : null;
  const collectionId = card.result && typeof card.result.collectionId === 'string' ? card.result.collectionId : null;
  return (
    <div className="rounded-2xl border bg-surface p-3.5 text-sm" data-testid="assistant-action">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{a.actions[card.tool] ?? card.tool}</p>
        <Badge tone={tone}>{a.status[card.status]}</Badge>
      </div>
      <p className="mt-1.5 text-foreground" dir="auto">
        {card.summary}
      </p>
      {card.status === 'proposed' && (
        <>
          <p className="mt-1 text-xs text-muted-foreground">{a.confirmHint}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void decide('confirm')} loading={busy === 'confirm'} disabled={busy !== null}>
              {busy !== 'confirm' && <Check aria-hidden />} {a.confirm}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void decide('cancel')} loading={busy === 'cancel'} disabled={busy !== null}>
              {busy !== 'cancel' && <X aria-hidden />} {a.cancel}
            </Button>
          </div>
        </>
      )}
      {card.status === 'failed' && <p className="mt-1.5 text-foreground">{(card.error && a.failures[card.error]) || a.failedDefault}</p>}
      {card.status === 'executed' && (entryId || collectionId) && (
        <Link href={entryId ? `/notebook/${entryId}` : `/collections/${collectionId}`} className="mt-2 inline-block font-medium text-foreground underline underline-offset-4">
          {entryId ? a.openEntry : a.openCollection}
        </Link>
      )}
      {error && (
        <Alert tone="error" className="mt-2">
          {error}
        </Alert>
      )}
    </div>
  );
}
