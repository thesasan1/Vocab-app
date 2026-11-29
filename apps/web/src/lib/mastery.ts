/** The three self-check criteria (AGENTS.md §9.2); the sentence is the fourth piece of evidence. Labels live in `t.mastery.checks`. */
export const MASTERY_CHECKS = ['meaningRecalled', 'structureUnderstood', 'usageDemonstrated'] as const;

export type SentenceProblem = 'empty' | 'tooShort' | 'tooLong' | 'justTerm';

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/**
 * Client-side check of the example sentence, mirroring the engine's rule
 * (at least three words) and nudging the learner to actually use the term.
 * Returns the problem key (see `t.mastery.sentence`), or null when acceptable.
 */
export function masterySentenceProblem(sentence: string, term: string): SentenceProblem | null {
  const s = sentence.trim();
  if (!s) return 'empty';
  if (words(s).length < 3) return 'tooShort';
  if (s.length > 1000) return 'tooLong';
  if (s.toLowerCase() === term.trim().toLowerCase()) return 'justTerm';
  return null;
}
