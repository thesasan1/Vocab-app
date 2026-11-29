import type { AiCompletion, AiCompletionRequest, AiProvider } from './provider';

/**
 * Deterministic stand-in for development and tests. Clearly labelled: every
 * value starts with "[Mock]" and the API reports `isMock`, so nobody mistakes
 * it for real content. Not allowed in production (env validation).
 */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  readonly isMock = true;

  async complete(req: AiCompletionRequest): Promise<AiCompletion> {
    const payload = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(req.user)?.[1] ?? '{}') as { term?: string; fields?: string[] };
    const term = payload.term ?? '';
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
