import type { CategorySlug } from '@vocab/shared';

/**
 * Versioned prompt templates (AGENTS.md §7.6). Bump `version` whenever the
 * wording changes; every AI request records the version it used.
 */
export interface PromptTemplate {
  key: string;
  version: number;
  system: string;
}

const FIELD_GUIDE: Record<CategorySlug, string> = {
  expressions: `- meaningFa: the meaning in natural, accurate Persian (not a word-for-word translation).
- meaningEn: a short, plain English definition.
- example / additionalExample: natural, realistic English sentences using the expression.
- context: when and with whom it is used, in English, one or two sentences.
- register: one of "formal", "informal", "neutral".
- commonCombinations / relatedExpressions: arrays of short English strings.`,
  phrasal_verbs: `- meaningFa: the main meaning in natural, accurate Persian.
- explanationEn: a short, plain English explanation.
- verbPattern: the usage pattern, e.g. "put sth off" or "put off doing sth".
- transitivity: "transitive", "intransitive" or "both". Omit if unsure.
- separability: "separable", "inseparable", "both" or "not_applicable". Omit if unsure.
- example: a natural English sentence. additionalExamples: array of more sentences.
- commonObjects / synonyms / relatedPhrasalVerbs: arrays of short English strings.
- register: one of "formal", "informal", "neutral".`,
  common_mistakes: `The term is an INCORRECT English sentence or phrase written by a learner.
- correctSentence: the corrected version, changing as little as possible.
- explanationFa: why it is wrong and how to fix it, in natural, accurate Persian.
- explanationEn: the same explanation in plain English.
- grammarRule: the rule involved, in English, one or two sentences.
- whyItHappens: why Persian speakers tend to make this mistake, in English.
- additionalCorrectExamples / relatedMistakes: arrays of short English strings.`,
};

export function vocabularyPrompt(category: CategorySlug): PromptTemplate {
  return {
    key: `vocabulary.generate.${category}`,
    version: 1,
    system: `You help Persian-speaking learners build accurate English vocabulary notes.
Reply with ONE JSON object only. Include only the requested fields; omit a field rather than guess.
Field guide:
${FIELD_GUIDE[category]}
Rules:
- Natural, current English; realistic examples a native speaker would say.
- Persian must be accurate and idiomatic, written in Persian script.
- Never invent pronunciation or grammatical properties you are not sure of.
- If the term is ambiguous, misspelled, or has several common meanings, cover the most common one and explain in "_ambiguity" (English, one sentence).
- No markdown, no commentary outside the JSON.`,
  };
}

/** The user message: the task as data, so the mock provider and logs can read it back. */
export function vocabularyUserMessage(term: string, fields: string[], existing: Record<string, unknown>): string {
  return `Fill these fields for the term below. Values the learner already wrote are given for context; do not repeat or contradict them without reason.
\`\`\`json
${JSON.stringify({ term, fields, existing }, null, 2)}
\`\`\``;
}

/** Sentence-writing feedback (D-029). */
export function sentencePrompt(): PromptTemplate {
  return {
    key: 'practice.sentence',
    version: 1,
    system: `You are a kind, precise English teacher for Persian-speaking learners.
The learner wrote ONE sentence to practise a target term. Judge only whether the term is used correctly and naturally, plus any grammar errors in the sentence.
Reply with ONE JSON object: {"verdict": "correct" | "almost" | "incorrect", "corrected": string, "explanation": string}
- "correct": natural and correct. "corrected" repeats the sentence unchanged.
- "almost": the meaning is right but there are small errors or it sounds unnatural. "corrected" is the minimally fixed sentence.
- "incorrect": the term is misused or missing. "corrected" is a natural sentence that keeps the learner's idea.
- "explanation": one or two short sentences, written in the requested explanation language (Persian in Persian script, or English). Be encouraging and specific.
No markdown, no extra keys.`,
  };
}

export function sentenceUserMessage(term: string, category: string, sentence: string, explanationLanguage: string): string {
  return `\`\`\`json
${JSON.stringify({ task: 'sentence', term, category, sentence, explanationLanguage: explanationLanguage === 'fa' ? 'Persian' : 'English' }, null, 2)}
\`\`\``;
}
