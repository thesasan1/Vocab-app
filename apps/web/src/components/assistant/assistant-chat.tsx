'use client';

import type { AssistantContext } from '@vocab/shared';
import { ArrowUp, Check, Languages, Layers, MapPin, Moon, Navigation, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { linkHref, type ActionCard, type Card, type ChatMessage, type SendResponse } from '@/lib/assistant';
import { useAuth } from '@/lib/auth';
import { LOCALE_META, useI18n, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Markdown } from './markdown';

/** `previous`: the theme or language before the card ran, kept on this device so Undo can go back. */
type AppCard = Extract<Card, { type: 'app' }> & { previous?: string };

/** Runs what an app card asks (D-061): switch theme or language, or open a page. Undo goes back the same way. */
function useAppActions() {
  const router = useRouter();
  const { setTheme } = useTheme();
  const { setLocale } = useI18n();
  const { status, api } = useAuth();
  const setLanguage = useCallback(
    (l: Locale) => {
      setLocale(l);
      if (status === 'authenticated') void api.request('/me/settings', { method: 'PATCH', body: { interfaceLanguage: l } }).catch(() => undefined);
    },
    [api, setLocale, status],
  );
  const run = useCallback(
    (card: AppCard) => {
      if (card.kind === 'theme') setTheme(card.theme);
      else if (card.kind === 'language') setLanguage(card.language);
      else router.push(card.href);
    },
    [router, setLanguage, setTheme],
  );
  return { run, setTheme, setLanguage };
}

/**
 * The learning assistant's conversation (D-059), used full screen on /assistant and in the
 * panel every app page can open. Results, links and proposed changes are cards the server
 * built from real data; a change runs only when the learner confirms its card.
 */
export function AssistantChat({
  conversationId,
  onConversation,
  context,
}: {
  conversationId: string | null;
  onConversation?: (id: string) => void;
  context?: AssistantContext;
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
  const logRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { run } = useAppActions();
  const { theme } = useTheme();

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

  // Keep the newest message in view. In the panel the conversation scrolls itself; on the
  // assistant page it grows and the page scrolls. Never scroll anything else (that made the
  // panel jump to empty space).
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const behavior = messages.length > 1 ? 'smooth' : 'auto';
    if (log.scrollHeight > log.clientHeight + 1) log.scrollTo({ top: log.scrollHeight, behavior });
    else endRef.current?.scrollIntoView({ block: 'nearest', behavior });
  }, [messages.length, busy]);

  // The input grows with the text, up to a few lines.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const onPage = Boolean(context?.entryId || context?.collectionId);

  async function send(message: string) {
    const m = message.trim();
    if (!m || busy) return;
    // The message shows at once and the input is free again; the reply follows (D-061).
    const pending: ChatMessage = { id: `pending-${Date.now()}`, role: 'user', content: m, createdAt: new Date().toISOString(), cards: [] };
    setMessages((prev) => [...prev, pending]);
    setText('');
    setBusy(true);
    setError(null);
    try {
      const r = await api.request<SendResponse>('/assistant/messages', {
        method: 'POST',
        body: { message: m, language: locale, ...(conversationId ? { conversationId } : {}), ...(context ? { context } : {}) },
      });
      setMock(r.mock);
      // Note what each app card replaces before running it, for Undo (D-061).
      const received = r.messages.map((x) => ({
        ...x,
        cards: x.cards.map((c) => (c.type === 'app' && c.kind !== 'page' ? { ...c, previous: c.kind === 'theme' ? theme : locale } : c)),
      }));
      setMessages((prev) => [...prev.filter((x) => x.id !== pending.id), ...received]);
      if (r.conversation.id !== conversationId) {
        loadedFor.current = r.conversation.id;
        onConversation?.(r.conversation.id);
      }
      for (const c of received.flatMap((x) => x.cards)) if (c.type === 'app') run(c);
    } catch (e) {
      setMessages((prev) => prev.filter((x) => x.id !== pending.id));
      setText((cur) => cur || m);
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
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
    <div className="flex min-h-0 flex-auto flex-col">
      <div ref={logRef} role="log" aria-label={a.dialogTitle} className="-mx-1 min-h-0 flex-auto space-y-4 overflow-y-auto overscroll-contain px-1 pb-2">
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
          <div className="flex items-start" data-testid="assistant-typing">
            <p className="sr-only">{a.thinking}</p>
            <div aria-hidden className="flex items-center gap-1 rounded-2xl border bg-surface px-3.5 py-3">
              {[0, 150, 300].map((d) => (
                <span key={d} className="size-1.5 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none" style={{ animationDelay: `${d}ms` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} aria-hidden />
      </div>

      {error && <Alert tone="error" className="mb-2">{error}</Alert>}

      <form onSubmit={onSubmit} className="mt-2 shrink-0 border-t pt-3">
        {(onPage || mock) && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {onPage && (
              <Badge tone="accent">
                <MapPin className="size-3" aria-hidden /> <span title={a.onPageHint}>{a.onPage}</span>
              </Badge>
            )}
            {mock && <Badge tone="warning">{a.mock}</Badge>}
          </div>
        )}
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
            rows={1}
            maxLength={2000}
            dir="auto"
            enterKeyHint="send"
            placeholder={a.placeholder}
            className="max-h-40 min-h-11 flex-1 resize-none overflow-y-auto rounded-2xl border bg-surface px-3.5 py-2.5 text-[15px] leading-6 text-foreground transition-[height] duration-150 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <Button type="submit" size="icon" className="size-11 shrink-0 rounded-2xl transition-opacity" disabled={!text.trim() || busy} aria-label={a.send}>
            <ArrowUp aria-hidden />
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
      <div dir="auto" className={cn('max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed animate-enter motion-reduce:animate-none', mine ? 'whitespace-pre-wrap bg-accent-soft text-foreground' : 'border bg-surface text-foreground')}>
        {mine ? message.content : <Markdown text={message.content} />}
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
    case 'insights':
      return <InsightsView card={card} />;
    case 'quiz':
      return <QuizView card={card} />;
    case 'action':
      return <ActionView card={card} onChange={onAction} />;
    case 'app':
      return <AppView card={card} />;
  }
}

/** What an app action did (D-061), with Undo for theme and language and Open for a page. */
function AppView({ card }: { card: AppCard }) {
  const { t } = useI18n();
  const { setTheme, setLanguage } = useAppActions();
  const a = t.assistant.app;
  const before = card.previous;
  const Icon = card.kind === 'theme' ? Moon : card.kind === 'language' ? Languages : Navigation;
  const label =
    card.kind === 'theme' ? a.theme(t.common.themes[card.theme]) : card.kind === 'language' ? a.language(LOCALE_META[card.language].label) : a.opened(a.pages[card.page]);
  const canUndo = (card.kind === 'theme' && before && before !== card.theme) || (card.kind === 'language' && before && before !== card.language);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-surface px-3.5 py-2.5 text-sm" data-testid="assistant-app">
      <p className="flex items-center gap-2 font-medium">
        <Icon className="size-4 text-muted-foreground" aria-hidden /> {label}
      </p>
      {card.kind === 'page' ? (
        <Button asChild variant="ghost" size="sm">
          <Link href={card.href}>{a.open}</Link>
        </Button>
      ) : (
        canUndo && (
          <Button variant="ghost" size="sm" onClick={() => (card.kind === 'theme' ? setTheme(before as string) : setLanguage(before as Locale))}>
            <Undo2 aria-hidden /> {a.undo}
          </Button>
        )
      )}
    </div>
  );
}

function InsightsView({ card }: { card: Extract<Card, { type: 'insights' }> }) {
  const { t, fmt } = useI18n();
  const a = t.assistant.insights;
  const box = 'rounded-2xl border bg-surface p-3.5 text-sm';
  if (card.reviews === 0) return <p className={cn(box, 'text-muted-foreground')}>{a.none}</p>;
  return (
    <div className={box}>
      <p className="font-medium">{a.title(card.days)}</p>
      <dl className="mt-2 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-muted-foreground">{a.reviews}</dt>
          <dd className="text-lg font-semibold tabular-nums">{fmt.num(card.reviews)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{a.recall}</dt>
          <dd className="text-lg font-semibold tabular-nums">{card.retention === null ? '—' : `${fmt.num(card.retention)}%`}</dd>
        </div>
      </dl>
      {card.byCategory.length > 1 && (
        <ul className="mt-2 space-y-1">
          {card.byCategory.map((c) => (
            <li key={c.category} className="flex justify-between gap-2">
              <span>{t.categories[c.category as keyof typeof t.categories]?.name ?? c.category}</span>
              <span className="tabular-nums text-muted-foreground">{c.retention === null ? '—' : `${fmt.num(c.retention)}%`}</span>
            </li>
          ))}
        </ul>
      )}
      {card.repeated.length > 0 && (
        <>
          <p className="mt-3 text-xs font-medium text-muted-foreground">{a.repeated}</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {card.repeated.map((e) => (
              <li key={e.id}>
                <Link href={`/notebook/${e.id}`} dir="auto" className="inline-block rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-foreground underline-offset-4 hover:underline">
                  {e.term}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {card.recent.length > 0 && (
        <>
          <p className="mt-3 text-xs font-medium text-muted-foreground">{a.recent}</p>
          <ul className="mt-1 divide-y">
            {card.recent.map((e, i) => (
              <li key={`${e.id}-${i}`} className="flex items-baseline justify-between gap-2 py-1.5">
                <Link href={`/notebook/${e.id}`} dir="auto" className="text-foreground underline-offset-4 hover:underline">
                  {e.term}
                </Link>
                <span className="text-xs text-muted-foreground">
                  {t.outcomes[e.outcome as 'difficult' | 'forgotten'] ?? e.outcome} · {fmt.day(e.on)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** A quiz in the chat (D-060): answers are checked by the practice endpoint and never touch the schedule. */
function QuizView({ card }: { card: Extract<Card, { type: 'quiz' }> }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const q = t.assistant.quiz;
  const [answers, setAnswers] = useState<Record<number, { choice: string; correct: boolean; answer: string }>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = 'rounded-2xl border bg-surface p-3.5 text-sm';
  if (card.questions.length === 0) return <p className={cn(box, 'text-muted-foreground')}>{q.empty}</p>;

  async function choose(i: number, choice: string) {
    const question = card.questions[i]!;
    setBusy(i);
    setError(null);
    try {
      const r = await api.request<{ correct: boolean; correctAnswer: string }>('/practice/answer', { method: 'POST', body: { entryId: question.entryId, mode: question.mode, choice } });
      setAnswers((prev) => ({ ...prev, [i]: { choice, correct: r.correct, answer: r.correctAnswer } }));
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  }

  const done = Object.keys(answers).length;
  const right = Object.values(answers).filter((a) => a.correct).length;
  const modeTitle = t.practice.modes[card.mode as keyof typeof t.practice.modes]?.title;
  return (
    <div className={box} data-testid="assistant-quiz">
      {modeTitle && <p className="font-medium">{modeTitle}</p>}
      <ol className="mt-2 space-y-4">
        {card.questions.map((question, i) => {
          const a = answers[i];
          return (
            <li key={`${question.entryId}-${i}`}>
              <p className="text-xs text-muted-foreground">{q.question(i + 1, card.questions.length)}</p>
              <p className="mt-0.5 font-medium" dir="auto">
                {question.prompt}
              </p>
              <div className="mt-2 flex flex-col gap-1.5" role="group" aria-label={q.question(i + 1, card.questions.length)}>
                {question.options.map((o) => {
                  const picked = a?.choice === o;
                  const isAnswer = a && a.answer === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      disabled={Boolean(a) || busy === i}
                      onClick={() => void choose(i, o)}
                      dir={question.optionsFa ? 'rtl' : 'auto'}
                      aria-pressed={picked || undefined}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-start text-foreground transition-colors hover:bg-surface-2 disabled:cursor-default',
                        isAnswer && 'border-success bg-success-soft hover:bg-success-soft',
                        picked && !a?.correct && 'border-danger bg-danger-soft hover:bg-danger-soft',
                      )}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
              {a && (
                <p className="mt-1.5 text-xs font-medium text-foreground" dir="auto">
                  {a.correct ? q.correct : q.answer(a.answer)}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {done === card.questions.length && <p className="mt-3 font-medium">{q.score(right, card.questions.length)}</p>}
      {error && (
        <Alert tone="error" className="mt-2">
          {error}
        </Alert>
      )}
    </div>
  );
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
