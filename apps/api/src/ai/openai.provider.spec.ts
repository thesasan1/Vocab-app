import { costMicroUsd, extractJsonText, OpenAiProvider, openRouterProvider } from './openai.provider';
import { AiPermanentError, AiTransientError } from './provider';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('OpenAiProvider', () => {
  it('sends a JSON-mode chat completion and reads usage', async () => {
    const fetchMock = jest.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      json(200, { model: 'gpt-4o-mini-2024-07-18', choices: [{ message: { content: '{"meaningEn":"x"}' } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }),
    );
    const p = new OpenAiProvider('sk-test', 'gpt-4o-mini', 'https://api.example.com/v1/', fetchMock as unknown as typeof fetch);
    const out = await p.complete({ system: 'sys', user: 'usr', timeoutMs: 1000 });
    expect(out).toEqual({ text: '{"meaningEn":"x"}', model: 'gpt-4o-mini-2024-07-18', inputTokens: 100, outputTokens: 50 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
    expect(JSON.parse(init!.body as string)).toMatchObject({ model: 'gpt-4o-mini', response_format: { type: 'json_object' }, messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }] });
  });

  it('classifies failures', async () => {
    const make = (status: number) => new OpenAiProvider('k', 'm', 'https://x', (async () => json(status, {})) as unknown as typeof fetch);
    await expect(make(500).complete({ system: '', user: '', timeoutMs: 1000 })).rejects.toBeInstanceOf(AiTransientError);
    await expect(make(429).complete({ system: '', user: '', timeoutMs: 1000 })).rejects.toBeInstanceOf(AiTransientError);
    await expect(make(401).complete({ system: '', user: '', timeoutMs: 1000 })).rejects.toBeInstanceOf(AiPermanentError);
    const network = new OpenAiProvider('k', 'm', 'https://x', (async () => Promise.reject(new Error('boom'))) as unknown as typeof fetch);
    await expect(network.complete({ system: '', user: '', timeoutMs: 1000 })).rejects.toBeInstanceOf(AiTransientError);
  });

  it('times out', async () => {
    const slow = new OpenAiProvider('k', 'm', 'https://x', ((_u: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch);
    await expect(slow.complete({ system: '', user: '', timeoutMs: 20 })).rejects.toThrow('timed out');
  });

  it('estimates cost for known models only', () => {
    expect(costMicroUsd('gpt-4o-mini-2024-07-18', 1000, 1000)).toBe(750);
    expect(costMicroUsd('unknown-model', 1000, 1000)).toBeNull();
    expect(costMicroUsd('gpt-4o-mini', undefined, 10)).toBeNull();
  });
});

describe('OpenRouter', () => {
  it('calls OpenRouter with the key, model and attribution headers', async () => {
    const fetchMock = jest.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      json(200, { model: 'google/gemma-4-31b-it:free', choices: [{ message: { content: '```json\n{"meaningEn":"x"}\n```' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }),
    );
    const p = openRouterProvider('or-key', 'openrouter/free', 'https://vocab.example.com', fetchMock as unknown as typeof fetch);
    expect(p.name).toBe('openrouter');
    expect(p.model).toBe('openrouter/free');
    const out = await p.complete({ system: 's', user: 'u', timeoutMs: 1000 });
    expect(out).toEqual({ text: '{"meaningEn":"x"}', model: 'google/gemma-4-31b-it:free', inputTokens: 10, outputTokens: 5 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    const headers = init!.headers as Record<string, string>;
    expect(headers).toMatchObject({ Authorization: 'Bearer or-key', 'HTTP-Referer': 'https://vocab.example.com', 'X-Title': 'Vocab' });
    expect(JSON.parse(init!.body as string)).toMatchObject({ model: 'openrouter/free', response_format: { type: 'json_object' } });
  });

  it('unwraps JSON that free models wrap in fences or prose', () => {
    expect(extractJsonText('{"a":1}')).toBe('{"a":1}');
    expect(extractJsonText('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(extractJsonText('Here you go: {"a":{"b":2}} Hope it helps!')).toBe('{"a":{"b":2}}');
    expect(extractJsonText('no json here')).toBe('no json here');
  });

  it('records free models at zero cost', () => {
    expect(costMicroUsd('google/gemma-4-31b-it:free', 1000, 1000)).toBe(0);
    expect(costMicroUsd('openrouter/free', 1000, 1000)).toBe(0);
  });
});
