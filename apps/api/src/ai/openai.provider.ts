import { AiPermanentError, AiTransientError, type AiCompletion, type AiCompletionRequest, type AiProvider } from './provider';

/**
 * OpenAI (or any OpenAI-compatible endpoint) via the Chat Completions API with
 * JSON-object output. Uses fetch directly: no SDK dependency, easy to swap.
 */
export class OpenAiProvider implements AiProvider {
  readonly isMock = false;
  readonly name: string;
  private readonly extraHeaders: Record<string, string>;

  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
    options: { name?: string; headers?: Record<string, string> } = {},
  ) {
    this.name = options.name ?? 'openai';
    this.extraHeaders = options.headers ?? {};
  }

  async complete(req: AiCompletionRequest): Promise<AiCompletion> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { ...this.extraHeaders, Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.3,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.user },
          ],
        }),
        signal: controller.signal,
      });
    } catch (e) {
      throw new AiTransientError(controller.signal.aborted ? 'AI request timed out' : `AI network error: ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 429 || res.status >= 500) throw new AiTransientError(`AI provider returned ${res.status}`);
    if (!res.ok) throw new AiPermanentError(`AI provider returned ${res.status}`);
    const body = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const text = body.choices?.[0]?.message?.content;
    if (!text) throw new AiTransientError('AI provider returned no content');
    return { text: extractJsonText(text), model: body.model ?? this.model, inputTokens: body.usage?.prompt_tokens, outputTokens: body.usage?.completion_tokens };
  }
}

/**
 * OpenRouter (D-039): one API for many models, including free ones. Uses the
 * OpenAI-compatible endpoint. The default model `openrouter/free` routes to a
 * currently available free model that supports JSON output.
 */
export function openRouterProvider(apiKey: string, model: string, appUrl: string, fetchImpl: typeof fetch = fetch): OpenAiProvider {
  return new OpenAiProvider(apiKey, model, 'https://openrouter.ai/api/v1', fetchImpl, {
    name: 'openrouter',
    // Optional attribution headers OpenRouter documents; they never carry user data.
    headers: { 'HTTP-Referer': appUrl, 'X-Title': 'Vocab' },
  });
}

/**
 * Some (especially free) models wrap JSON in a ```json fence or add a sentence
 * around it even in JSON mode. Return the JSON object text when we can find
 * one, otherwise the original text (the caller's validation then rejects it).
 */
export function extractJsonText(text: string): string {
  const t = text.trim();
  if (t.startsWith('{') && t.endsWith('}')) return t;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fenced?.[1]?.trim().startsWith('{')) return fenced[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  return start >= 0 && end > start ? t.slice(start, end + 1) : t;
}

/** USD per 1M tokens [input, output] for cost tracking; unknown models record no cost. */
const PRICES: Record<string, [number, number]> = {
  'gpt-4o-mini': [0.15, 0.6],
  'gpt-4o': [2.5, 10],
  'gpt-4.1-mini': [0.4, 1.6],
  'gpt-4.1': [2, 8],
};

export function costMicroUsd(model: string, inputTokens?: number, outputTokens?: number): number | null {
  if (model.endsWith(':free') || model === 'openrouter/free') return 0; // OpenRouter free models
  const key = Object.keys(PRICES).find((k) => model === k || model.startsWith(`${k}-`));
  if (!key || inputTokens === undefined || outputTokens === undefined) return null;
  const [i, o] = PRICES[key]!;
  return Math.round(inputTokens * i + outputTokens * o); // per-1M price × tokens = micro-USD
}
