/** The four mastery criteria (AGENTS.md §9.2); the sentence is the fourth piece of evidence. */
export const MASTERY_CHECKS = [
  { name: 'meaningRecalled', label: 'Recall the meaning', hint: 'You know what it means without a hint.' },
  { name: 'structureUnderstood', label: 'Explain how it’s built', hint: 'Its grammar or pattern, and what it combines with.' },
  { name: 'usageDemonstrated', label: 'Use it naturally', hint: 'You’d use it in the right situation without thinking twice.' },
] as const;

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/**
 * Client-side check of the example sentence, mirroring the engine's rule
 * (at least three words) and nudging the learner to actually use the term.
 * Returns a message, or null when acceptable.
 */
export function masterySentenceProblem(sentence: string, term: string): string | null {
  const s = sentence.trim();
  if (!s) return 'Write a sentence that uses it.';
  if (words(s).length < 3) return 'Use at least three words.';
  if (s.length > 1000) return 'Keep it under 1,000 characters.';
  if (s.toLowerCase() === term.trim().toLowerCase()) return 'Write a full sentence, not just the term itself.';
  return null;
}
