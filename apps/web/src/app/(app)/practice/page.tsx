'use client';

import { CheckCircle2, ListChecks, PenLine, SpellCheck2, TextCursorInput, XCircle, type LucideIcon } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { ScopeBar } from '@/components/scope-bar';
import { SentencePractice } from '@/components/sentence-practice';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useAiEnabled } from '@/lib/use-ai-status';
import { scopeFromParams, scopeToApiQuery } from '@/lib/scope';
import { cn } from '@/lib/utils';

type Mode = 'meaning_choice' | 'complete_sentence' | 'correct_version' | 'sentence';

/** Each mode gets its own icon and tint so the four cards read apart at a glance. */
const MODE_LOOK: Record<Mode, { Icon: LucideIcon; tint: string }> = {
  meaning_choice: { Icon: ListChecks, tint: 'bg-accent-soft text-accent-soft-foreground' },
  complete_sentence: { Icon: TextCursorInput, tint: 'bg-success-soft text-success' },
  correct_version: { Icon: SpellCheck2, tint: 'bg-warning-soft text-warning' },
  sentence: { Icon: PenLine, tint: 'bg-danger-soft text-danger' },
};
interface ModeInfo {
  mode: Mode;
  available: number;
  minimum: number;
}
interface Question {
  entryId: string;
  mode: Mode;
  prompt: string;
  options: string[];
  optionsFa: boolean;
}
type Result = { correct: boolean; correctAnswer: string };

export default function PracticePage() {
  return (
    <Suspense>
      <Practice />
    </Suspense>
  );
}

function Practice() {
  const { api } = useAuth();
  const { t } = useI18n();
  const qs = useSearchParams().toString();
  // Practice only what's in a collection when opened from one (D-050).
  const scope = useMemo(() => scopeFromParams(new URLSearchParams(qs)), [qs]);
  const scopeQ = useMemo(() => scopeToApiQuery({ ...scope, focus: 'all' }), [scope]);
  const [modes, setModes] = useState<ModeInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<{ mode: Mode; questions: Question[] } | null>(null);
  const [writing, setWriting] = useState(false);
  const aiEnabled = useAiEnabled();

  const load = useCallback(() => {
    setError(null);
    api.request<ModeInfo[]>(`/practice/modes${scopeQ ? `?${scopeQ}` : ''}`).then(setModes, (e: unknown) => setError(errorMessage(e, t)));
  }, [api, t, scopeQ]);
  useEffect(load, [load]);

  async function start(mode: Mode) {
    setError(null);
    if (mode === 'sentence') return setWriting(true);
    try {
      setQuiz(await api.request<{ mode: Mode; questions: Question[] }>(`/practice/quiz?mode=${mode}&count=10${scopeQ ? `&${scopeQ}` : ''}`));
    } catch (e) {
      setError(errorMessage(e, t));
    }
  }

  if (writing) return <SentencePractice onExit={() => setWriting(false)} collectionIds={scope.collectionIds} nested={scope.nested} />;
  if (quiz && quiz.questions.length > 0) return <Quiz key={`${quiz.mode}-${quiz.questions[0]!.entryId}`} quiz={quiz} onAgain={() => start(quiz.mode)} onExit={() => { setQuiz(null); load(); }} />;

  return (
    <>
      <PageHeader title={t.nav.practice} description={t.practice.subtitle} />
      <ScopeBar scope={{ ...scope, focus: 'all' }} path="/practice" />
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}
      {!modes ? (
        <div className="grid gap-4 sm:grid-cols-3" aria-busy>
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label={t.practice.choose}>
          {modes.filter((m) => m.mode !== 'sentence' || aiEnabled !== false).map((m) => {
            const ready = m.available >= m.minimum;
            const { Icon, tint } = MODE_LOOK[m.mode];
            return (
              <li key={m.mode}>
                <Card className="flex h-full flex-col p-5 transition-shadow hover:shadow-lg" data-testid={`mode-${m.mode}`}>
                  <span className={cn('grid size-11 place-items-center rounded-2xl', tint)}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h2 className="mt-3 font-semibold">{t.practice.modes[m.mode].title}</h2>
                  <p className="mt-1 flex-1 text-sm text-muted-foreground">{t.practice.modes[m.mode].body}</p>
                  <p className="mt-3 text-xs text-muted-foreground">{ready ? t.practice.available(m.available) : t.practice.needMore(m.minimum - m.available)}</p>
                  <Button className="mt-3" onClick={() => start(m.mode)} disabled={!ready}>
                    {t.practice.start}
                  </Button>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Quiz({ quiz, onAgain, onExit }: { quiz: { mode: Mode; questions: Question[] }; onAgain: () => void; onExit: () => void }) {
  const { api } = useAuth();
  const { t, dir } = useI18n();
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const q = quiz.questions[i]!;
  const total = quiz.questions.length;

  useEffect(() => headingRef.current?.focus(), [i, done]);

  async function choose(option: string) {
    if (result || picked) return;
    setPicked(option);
    setError(null);
    try {
      const r = await api.request<Result>('/practice/answer', { method: 'POST', body: { entryId: q.entryId, mode: q.mode, choice: option } });
      setResult(r);
      if (r.correct) setScore((s) => s + 1);
    } catch (e) {
      setPicked(null);
      setError(errorMessage(e, t));
    }
  }

  function next() {
    if (i + 1 >= total) return setDone(true);
    setI(i + 1);
    setPicked(null);
    setResult(null);
  }

  if (done)
    return (
      <>
        <PageHeader title={t.nav.practice} />
        <Card className="flex flex-col items-center px-6 py-12 text-center">
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
            {t.practice.resultTitle}
          </h2>
          <p className="mt-2 text-3xl font-semibold" data-testid="score">
            {t.practice.score(score, total)}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button onClick={onAgain}>{t.practice.again}</Button>
            <Button variant="secondary" onClick={onExit}>
              {t.practice.otherModes}
            </Button>
          </div>
        </Card>
      </>
    );

  const ask = q.mode === 'meaning_choice' ? t.practice.whatMeans : q.mode === 'complete_sentence' ? t.practice.fillGap : t.practice.whichCorrect;
  const align = dir === 'rtl' ? 'text-right' : 'text-left';
  return (
    <>
      <PageHeader title={t.practice.modes[q.mode].title} description={t.practice.question(i + 1, total)} />
      <Card className="p-6 sm:p-8">
        <p className="text-sm text-muted-foreground">{ask}</p>
        {q.mode !== 'correct_version' && (
          <h2 ref={headingRef} tabIndex={-1} dir="ltr" lang="en" className={cn('mt-3 break-words text-2xl font-semibold outline-none sm:text-3xl', align)}>
            {q.prompt}
          </h2>
        )}
        {q.mode === 'correct_version' && <h2 ref={headingRef} tabIndex={-1} className="sr-only">{ask}</h2>}
        {error && (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        )}
        <div className="mt-6 grid gap-2" role="group" aria-label={ask}>
          {q.options.map((o) => {
            const isAnswer = result && o === result.correctAnswer;
            const isWrongPick = result && picked === o && !result.correct;
            return (
              <button
                key={o}
                type="button"
                onClick={() => choose(o)}
                disabled={!!result || !!picked}
                dir={q.optionsFa ? 'rtl' : 'ltr'}
                lang={q.optionsFa ? 'fa' : 'en'}
                className={cn(
                  'rounded-xl border bg-surface px-4 py-3 text-[15px] transition-colors hover:border-accent/50 disabled:cursor-default',
                  q.optionsFa ? 'text-right' : align,
                  isAnswer && 'border-success bg-success-soft',
                  isWrongPick && 'border-danger bg-danger-soft',
                )}
              >
                {o}
              </button>
            );
          })}
        </div>
        <div aria-live="polite">
          {result && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className={cn('flex items-center gap-2 font-medium', result.correct ? 'text-success' : 'text-danger')}>
                {result.correct ? <CheckCircle2 className="size-5" aria-hidden /> : <XCircle className="size-5" aria-hidden />}
                {result.correct ? t.practice.correct : t.practice.incorrect}
                {!result.correct && (
                  <bdi dir={q.optionsFa ? 'rtl' : 'ltr'} className="text-foreground">
                    {result.correctAnswer}
                  </bdi>
                )}
              </p>
              <Button onClick={next} autoFocus>
                {i + 1 >= total ? t.practice.finish : t.practice.next}
              </Button>
            </div>
          )}
        </div>
      </Card>
    </>
  );
}
