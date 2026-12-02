'use client';

import { RefreshCw, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TextareaField } from '@/components/ui/form-controls';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { entrySummary, type Entry, type EntryPage } from '@/lib/vocabulary';

interface Feedback {
  verdict: 'correct' | 'almost' | 'incorrect';
  corrected: string;
  explanation: string;
  mock: boolean;
}

const TONE = { correct: 'border-success/50 bg-success-soft/50', almost: 'border-warning/50 bg-warning-soft/50', incorrect: 'border-danger/50 bg-danger-soft/50' } as const;

/** Write-a-sentence practice with AI feedback (D-029). Picks a random entry from the notebook. */
/** `collectionIds`: practise only words from that collection (the first one, when several are given). */
export function SentencePractice({ onExit, collectionIds = [], nested = true }: { onExit: () => void; collectionIds?: string[]; nested?: boolean }) {
  const scoped = collectionIds[0] ? `&collectionId=${collectionIds[0]}&nested=${nested}` : '';
  const { api } = useAuth();
  const { t, dir } = useI18n();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [sentence, setSentence] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const pick = useCallback((list: Entry[], not?: string) => {
    const pool = list.length > 1 ? list.filter((e) => e.id !== not) : list;
    setEntry(pool[Math.floor(Math.random() * pool.length)] ?? null);
    setSentence('');
    setFeedback(null);
    setError(null);
  }, []);

  useEffect(() => {
    api.request<EntryPage>(`/vocabulary?limit=100${scoped}`).then(
      (p) => {
        setEntries(p.items);
        pick(p.items);
      },
      (e: unknown) => setError(errorMessage(e, t)),
    );
  }, [api, t, pick, scoped]);

  useEffect(() => headingRef.current?.focus(), [entry?.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!entry || sentence.trim().length < 3) return;
    setBusy(true);
    setError(null);
    try {
      setFeedback(await api.request<Feedback>('/practice/sentence', { method: 'POST', body: { entryId: entry.id, sentence } }));
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  const align = dir === 'rtl' ? 'text-right' : 'text-left';
  const summary = entry ? entrySummary(entry) : null;
  return (
    <>
      <PageHeader title={t.practice.modes.sentence.title} description={t.practice.modes.sentence.body} />
      {!entries ? (
        error ? <Alert tone="error">{error}</Alert> : <Skeleton className="h-64" />
      ) : !entry ? null : (
        <Card className="p-6 sm:p-8" data-testid="sentence-practice">
          <p className="text-sm text-muted-foreground">{t.practice.writePrompt}</p>
          <h2 ref={headingRef} tabIndex={-1} dir="ltr" lang="en" className={cn('mt-2 break-words text-2xl font-semibold outline-none sm:text-3xl', align)}>
            {entry.term}
          </h2>
          {summary && (
            <p dir={summary.fa ? 'rtl' : 'ltr'} lang={summary.fa ? 'fa' : 'en'} className={cn('mt-1 text-muted-foreground', align)}>
              {summary.text}
            </p>
          )}
          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            <TextareaField label={t.practice.yourSentence} name="sentence" dir="ltr" lang="en" rows={3} maxLength={1000} value={sentence} onChange={(ev) => setSentence(ev.target.value)} disabled={busy || !!feedback} />
            {error && <Alert tone="error">{error}</Alert>}
            {!feedback && (
              <Button type="submit" loading={busy} disabled={sentence.trim().length < 3}>
                <Sparkles aria-hidden /> {busy ? t.practice.checking : t.practice.check}
              </Button>
            )}
          </form>
          <div aria-live="polite">
            {feedback && (
              <section className={cn('mt-5 rounded-2xl border p-4', TONE[feedback.verdict])} data-testid="feedback">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{t.practice.verdicts[feedback.verdict]}</h3>
                  {feedback.mock && <Badge tone="warning">{t.ai.mock}</Badge>}
                </div>
                {feedback.verdict !== 'correct' && (
                  <div className="mt-3">
                    <p className="text-xs font-medium text-muted-foreground">{t.practice.suggested}</p>
                    <p dir="ltr" lang="en" className={cn('mt-0.5 font-medium', align)}>
                      {feedback.corrected}
                    </p>
                  </div>
                )}
                <p dir="auto" className="mt-3 text-sm">
                  {feedback.explanation}
                </p>
              </section>
            )}
          </div>
          {feedback && (
            <div className="mt-5 flex flex-wrap gap-2">
              <Button onClick={() => pick(entries, entry.id)} autoFocus>
                <RefreshCw aria-hidden /> {t.practice.anotherWord}
              </Button>
              {feedback.verdict !== 'correct' && (
                <Button variant="secondary" onClick={() => setFeedback(null)}>
                  {t.practice.tryAgainSentence}
                </Button>
              )}
              <Button variant="ghost" onClick={onExit}>
                {t.practice.done}
              </Button>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
