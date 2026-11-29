/**
 * Practice quiz builder (D-028). Pure: given the learner's entries, builds
 * multiple-choice questions whose right answer can be recomputed from the
 * entry alone, so the server checks answers without storing the quiz.
 */
export type Mode = 'meaning_choice' | 'complete_sentence' | 'correct_version';
export const MODES: readonly Mode[] = ['meaning_choice', 'complete_sentence', 'correct_version'];

export interface QuizEntry {
  id: string;
  category: string;
  term: string;
  data: Record<string, unknown>;
}

export interface Question {
  entryId: string;
  mode: Mode;
  prompt: string;
  /** For complete_sentence: the sentence with the term blanked out. */
  options: string[];
  /** Whether options are Persian (right-to-left). */
  optionsFa: boolean;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The meaning shown for an entry: Persian first, then English. */
export function meaningOf(e: QuizEntry): { text: string; fa: boolean } | null {
  const fa = str(e.data.meaningFa);
  if (fa) return { text: fa, fa: true };
  const en = str(e.data.meaningEn) ?? str(e.data.explanationEn);
  return en ? { text: en, fa: false } : null;
}

/** The example with the term blanked, when the example contains the term. */
export function blanked(e: QuizEntry): string | null {
  if (e.category === 'common_mistakes') return null;
  const ex = str(e.data.example);
  if (!ex) return null;
  const re = new RegExp(`\\b${escape(e.term.trim())}\\b`, 'i');
  return re.test(ex) ? ex.replace(re, '_____') : null;
}

/** The correct answer for an entry in a mode, or null when the entry can't be asked that way. */
export function correctAnswer(e: QuizEntry, mode: Mode): string | null {
  if (mode === 'meaning_choice') return e.category === 'common_mistakes' ? null : (meaningOf(e)?.text ?? null);
  if (mode === 'complete_sentence') return blanked(e) ? e.term.trim() : null;
  return e.category === 'common_mistakes' ? str(e.data.correctSentence) : null;
}

export function eligible(entries: readonly QuizEntry[], mode: Mode): QuizEntry[] {
  return entries.filter((e) => correctAnswer(e, mode) !== null);
}

/** Minimum entries a mode needs to make sensible distractors. */
export const MIN_ENTRIES: Record<Mode, number> = { meaning_choice: 4, complete_sentence: 4, correct_version: 1 };

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function buildQuiz(entries: readonly QuizEntry[], mode: Mode, count: number, rand: () => number = Math.random): Question[] {
  const pool = eligible(entries, mode);
  if (pool.length < MIN_ENTRIES[mode]) return [];
  return shuffle(pool, rand)
    .slice(0, count)
    .map((e) => {
      const answer = correctAnswer(e, mode)!;
      if (mode === 'correct_version') {
        return { entryId: e.id, mode, prompt: e.term, options: shuffle([answer, e.term.trim()], rand), optionsFa: false };
      }
      if (mode === 'meaning_choice') {
        const fa = meaningOf(e)!.fa;
        // Distractors in the same language as the answer.
        const others = pool.filter((o) => o.id !== e.id).map(meaningOf).filter((m) => m && m.fa === fa && m.text !== answer).map((m) => m!.text);
        const distractors = shuffle([...new Set(others)], rand).slice(0, 3);
        return { entryId: e.id, mode, prompt: e.term, options: shuffle([answer, ...distractors], rand), optionsFa: fa };
      }
      const others = pool.filter((o) => o.id !== e.id && o.term.trim().toLowerCase() !== answer.toLowerCase()).map((o) => o.term.trim());
      const distractors = shuffle([...new Set(others)], rand).slice(0, 3);
      return { entryId: e.id, mode, prompt: blanked(e)!, options: shuffle([answer, ...distractors], rand), optionsFa: false };
    })
    .filter((q) => q.options.length >= 2);
}
