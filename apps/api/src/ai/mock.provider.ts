import { AiPermanentError, type AiCompletion, type AiCompletionRequest, type AiProvider } from './provider';
import { heuristicCollectionSuggestion, type TreeNode } from '@vocab/shared';

/**
 * Deterministic stand-in for development and tests. Clearly labelled: every
 * value starts with "[Mock]" and the API reports `isMock`, so nobody mistakes
 * it for real content. Not allowed in production (env validation).
 */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  readonly isMock = true;

  async complete(req: AiCompletionRequest): Promise<AiCompletion> {
    const payload = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(req.user)?.[1] ?? '{}') as { task?: string; term?: string; fields?: string[]; sentence?: string; explanationLanguage?: string; text?: string };
    if (payload.task === 'duplicates') {
      // Deterministic: "same" when the two terms share their first word.
      const p = payload as unknown as { term: string; existing: { id: string; term: string }[] };
      const first = (t: string) => t.trim().toLowerCase().split(/\s+/)[0];
      return { text: JSON.stringify({ judgements: p.existing.map((e) => ({ id: e.id, same: first(e.term) === first(p.term), reason: '[Mock] judged by the first word' })) }), model: 'mock-1' };
    }
    if (payload.task === 'extract') {
      // Collections (D-056): the same name rules the app uses without AI.
      const p = payload as unknown as { sourceTitle?: string | null; collections?: TreeNode[] };
      const s = heuristicCollectionSuggestion(p.collections ?? [], { sourceTitle: p.sourceTitle, text: payload.text });
      const collections = { existing: s.existing.map((e) => ({ id: e.collectionId, confidence: e.confidence, reason: `[Mock] ${e.reason}` })), create: s.create };
      return { text: JSON.stringify({ items: mockExtract(payload.text ?? ''), collections }), model: 'mock-1' };
    }
    const term = payload.term ?? '';
    if (payload.task === 'sentence') {
      const s = payload.sentence ?? '';
      const used = s.toLowerCase().includes(term.toLowerCase());
      const fa = payload.explanationLanguage === 'Persian';
      return {
        text: JSON.stringify({
          verdict: used ? 'correct' : 'incorrect',
          corrected: used ? s : `[Mock] A sentence that uses "${term}".`,
          explanation: fa ? (used ? '[Mock] «' + term + '» را درست به کار بردید.' : '[Mock] «' + term + '» در جمله نیامده است.') : used ? `[Mock] You used "${term}" correctly.` : `[Mock] Your sentence doesn't use "${term}".`,
        }),
        model: 'mock-1',
      };
    }
    const out: Record<string, unknown> = {};
    for (const f of payload.fields ?? []) {
      if (/^(additional|common|related|synonyms)/.test(f) || f === 'synonyms') out[f] = [`[Mock] ${f} 1 for "${term}"`, `[Mock] ${f} 2 for "${term}"`];
      else if (f === 'register') out[f] = 'neutral';
      else if (f === 'transitivity') out[f] = 'transitive';
      else if (f === 'separability') out[f] = 'separable';
      else if (f.endsWith('Fa')) out[f] = `[Mock] معنی «${term}»`;
      else out[f] = `[Mock] ${f} for "${term}"`;
    }
    if (term.toLowerCase().includes('ambiguous')) out._ambiguity = '[Mock] This term has more than one common meaning.';
    return { text: JSON.stringify(out), model: 'mock-1' };
  }
}

/** AI turned off (AI_PROVIDER=none): every call fails as unavailable, nothing is sent anywhere. */
export class DisabledAiProvider implements AiProvider {
  readonly name = 'none';
  readonly isMock = false;
  async complete(): Promise<AiCompletion> {
    throw new AiPermanentError('AI is disabled on this server');
  }
}

/** A few known phrasal verbs and expressions, so mock captures look like real ones in dev and tests. */
const MOCK_LEXICON: Array<[RegExp, 'phrasal_verbs' | 'expressions', string]> = [
  [/\b(put|puts|putting) (\w+ )?off\b/i, 'phrasal_verbs', 'put off'],
  [/\b(get|gets|got|getting) along with\b/i, 'phrasal_verbs', 'get along with'],
  [/\b(hang|hangs|hung|hanging) out\b/i, 'phrasal_verbs', 'hang out'],
  [/\b(come|comes|came|coming) up with\b/i, 'phrasal_verbs', 'come up with'],
  [/\bbreak(s|ing)? the ice\b|\bbroke the ice\b/i, 'expressions', 'break the ice'],
  [/\bcall(s|ed|ing)? it a day\b/i, 'expressions', 'call it a day'],
  [/\bon the same page\b/i, 'expressions', 'on the same page'],
];

function mockExtract(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const items: unknown[] = [];
  for (const sentence of sentences) {
    for (const [re, category, term] of MOCK_LEXICON) {
      if (re.test(sentence)) items.push({ category, term, sentence, confidence: { category: 0.9, term: term === 'put off' ? 0.55 : 0.85 }, data: { meaningFa: `[Mock] معنی «${term}»` } });
    }
  }
  return items;
}
