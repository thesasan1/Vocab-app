/**
 * AI provider abstraction (AGENTS.md §7.6). The app depends on this interface,
 * never on a vendor SDK; adapters translate to each provider's API.
 */
export interface AiCompletionRequest {
  system: string;
  user: string;
  /** Hard deadline for the whole call. */
  timeoutMs: number;
}

export interface AiCompletion {
  /** Raw text the model returned (expected to be a JSON object). */
  text: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface AiProvider {
  readonly name: string;
  /** True for the development stand-in; the UI labels its output as mock. */
  readonly isMock: boolean;
  /** The configured model id, recorded on failed requests (a success records the model the API reports). */
  readonly model?: string;
  complete(req: AiCompletionRequest): Promise<AiCompletion>;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');

/** A failure worth one retry (timeout, network, 429/5xx from the provider). */
export class AiTransientError extends Error {}
/** A failure a retry won't fix (bad key, bad request). */
export class AiPermanentError extends Error {}
