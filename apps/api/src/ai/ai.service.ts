import { HttpException, HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { validateAssistantPlan, type AssistantPlan, duplicateJudgementSchema, fieldsToGenerate, validateAiSuggestions, validateExtraction, type AiGenerateRequest, type ExtractedItem } from '@vocab/shared';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { costMicroUsd } from './openai.provider';
import { z } from 'zod';
import { assistantPrompt, assistantUserMessage, duplicatePrompt, duplicateUserMessage, extractionPrompt, extractionUserMessage, sentencePrompt, sentenceUserMessage, vocabularyPrompt, vocabularyUserMessage } from './prompts';
import { AI_PROVIDER, AiPermanentError, AiTransientError, type AiCompletion, type AiProvider } from './provider';
import { BillingService } from '../billing/billing.service';

/** Never generated: pronunciation must not be fabricated (§7.4); notes are the learner's own. */
const NEVER_GENERATED = new Set(['pronunciation', 'notes']);
const MAX_ATTEMPTS = 2;

const feedbackSchema = z.object({
  verdict: z.enum(['correct', 'almost', 'incorrect']),
  corrected: z.string().trim().min(1).max(1000),
  explanation: z.string().trim().min(1).max(1000),
});

export interface SuggestionResult {
  requestId: string;
  provider: { name: string; mock: boolean };
  suggestions: Record<string, unknown>;
  rejected: { field: string; reason: string }[];
  ambiguity: string | null;
  fields: string[];
}

@Injectable()
export class AiService {
  private readonly log = new Logger(AiService.name);
  private readonly promptIds = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    @Inject(ENV) private readonly env: Env,
    private readonly billing: BillingService,
  ) {}

  status() {
    return { provider: this.provider.name, mock: this.provider.isMock, enabled: this.provider.name !== 'none' };
  }

  /**
   * Suggest values for an entry's empty fields (hybrid) or for an explicit set
   * of fields (regenerate selected). Output is validated field by field and
   * returned as a preview: nothing is saved to the entry here (§7.7).
   */
  async suggestEntry(userId: string, req: AiGenerateRequest, now = new Date()): Promise<SuggestionResult> {
    await this.enforceRateLimit(userId, now);
    const existing = req.mode === 'hybrid' ? req.existing : {};
    const fields = fieldsToGenerate(req.category, existing, req.fields).filter((f) => !NEVER_GENERATED.has(f));
    const provider = { name: this.provider.name, mock: this.provider.isMock };
    if (fields.length === 0) return { requestId: '', provider, suggestions: {}, rejected: [], ambiguity: null, fields };

    const prompt = vocabularyPrompt(req.category);
    const promptVersionId = await this.promptVersionId(prompt.key, prompt.version, prompt.system);
    const input = { category: req.category, term: req.term, mode: req.mode, fields, existing };
    const started = Date.now();

    let completion: AiCompletion | null = null;
    let error: string | null = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !completion; attempt++) {
      try {
        completion = await this.provider.complete({ system: prompt.system, user: vocabularyUserMessage(req.term, fields, existing), timeoutMs: this.env.AI_TIMEOUT_MS });
      } catch (e) {
        error = (e as Error).message;
        if (!(e instanceof AiTransientError) || attempt === MAX_ATTEMPTS) break;
      }
    }

    const base = { userId, promptVersionId, provider: this.provider.name, purpose: 'vocabulary.suggest', input: input as Prisma.InputJsonValue, latencyMs: Date.now() - started };
    if (!completion) {
      await this.prisma.aIRequest.create({ data: { ...base, model: this.provider.model ?? 'mock-1', status: 'FAILED', error } });
      this.log.warn(`AI suggestion failed for ${req.category}: ${error}`);
      throw new ServiceUnavailableException({ code: 'AI_UNAVAILABLE', message: 'The AI assistant is unavailable right now. You can keep filling the fields yourself.' });
    }

    let raw: unknown;
    try {
      raw = JSON.parse(completion.text);
    } catch {
      raw = null;
    }
    const validated = validateAiSuggestions(req.category, raw, { allowedFields: fields });
    const got = Object.keys(validated.suggestions).length;
    const status = raw === null || got === 0 ? 'FAILED' : validated.rejected.length > 0 ? 'PARTIAL' : 'SUCCEEDED';
    const row = await this.prisma.aIRequest.create({
      data: {
        ...base,
        model: completion.model,
        status,
        output: (raw ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        error: raw === null ? 'Response was not valid JSON' : validated.rejected.length ? JSON.stringify(validated.rejected).slice(0, 2000) : null,
        inputTokens: completion.inputTokens ?? null,
        outputTokens: completion.outputTokens ?? null,
        costMicroUsd: costMicroUsd(completion.model, completion.inputTokens, completion.outputTokens),
      },
    });
    if (raw === null) throw new HttpException({ code: 'AI_INVALID_RESPONSE', message: 'The AI returned something unusable. Try again.' }, HttpStatus.BAD_GATEWAY);
    return { requestId: row.id, provider, suggestions: validated.suggestions, rejected: validated.rejected, ambiguity: validated.ambiguity ?? null, fields };
  }

  /**
   * Feedback on a learner's practice sentence (D-029). Same safeguards as
   * suggestions: rate limit, timeout, one retry, schema validation, logging.
   */
  async sentenceFeedback(userId: string, input: { term: string; category: string; sentence: string; explanationLanguage: string }, now = new Date()) {
    await this.enforceRateLimit(userId, now);
    const prompt = sentencePrompt();
    const promptVersionId = await this.promptVersionId(prompt.key, prompt.version, prompt.system);
    const started = Date.now();
    let completion: AiCompletion | null = null;
    let error: string | null = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !completion; attempt++) {
      try {
        completion = await this.provider.complete({ system: prompt.system, user: sentenceUserMessage(input.term, input.category, input.sentence, input.explanationLanguage), timeoutMs: this.env.AI_TIMEOUT_MS });
      } catch (e) {
        error = (e as Error).message;
        if (!(e instanceof AiTransientError) || attempt === MAX_ATTEMPTS) break;
      }
    }
    const base = { userId, promptVersionId, provider: this.provider.name, purpose: 'practice.sentence', input: input as Prisma.InputJsonValue, latencyMs: Date.now() - started };
    if (!completion) {
      await this.prisma.aIRequest.create({ data: { ...base, model: this.provider.model ?? 'mock-1', status: 'FAILED', error } });
      throw new ServiceUnavailableException({ code: 'AI_UNAVAILABLE', message: 'The AI assistant is unavailable right now.' });
    }
    let parsed: z.infer<typeof feedbackSchema> | null = null;
    try {
      const r = feedbackSchema.safeParse(JSON.parse(completion.text));
      parsed = r.success ? r.data : null;
    } catch {
      parsed = null;
    }
    await this.prisma.aIRequest.create({
      data: {
        ...base,
        model: completion.model,
        status: parsed ? 'SUCCEEDED' : 'FAILED',
        output: ((): Prisma.InputJsonValue | typeof Prisma.JsonNull => {
          try {
            return JSON.parse(completion!.text) as Prisma.InputJsonValue;
          } catch {
            return Prisma.JsonNull;
          }
        })(),
        error: parsed ? null : 'Response did not match the feedback schema',
        inputTokens: completion.inputTokens ?? null,
        outputTokens: completion.outputTokens ?? null,
        costMicroUsd: costMicroUsd(completion.model, completion.inputTokens, completion.outputTokens),
      },
    });
    if (!parsed) throw new HttpException({ code: 'AI_INVALID_RESPONSE', message: 'The AI returned something unusable. Try again.' }, HttpStatus.BAD_GATEWAY);
    return { ...parsed, mock: this.provider.isMock };
  }

  /** True when AI is turned off on this server (nothing is ever sent anywhere). */
  get disabled() {
    return this.provider.name === 'none';
  }

  /**
   * Smart Capture extraction (D-051), run by the job worker. The plan's AI quota is checked
   * when the capture is submitted; this call is logged like every other and counts toward it.
   * Throws AiTransientError (retry), AiPermanentError, or AiInvalidOutputError.
   */
  async extractItems(
    userId: string,
    text: string,
    context: { sourceTitle?: string | null; collections?: { id: string; name: string; parentId: string | null }[] } = {},
  ): Promise<{ items: ExtractedItem[]; rejected: number; mock: boolean; collections: unknown }> {
    const prompt = extractionPrompt();
    const promptVersionId = await this.promptVersionId(prompt.key, prompt.version, prompt.system);
    const started = Date.now();
    const base = { userId, promptVersionId, provider: this.provider.name, purpose: 'capture.extract', input: { length: text.length } as Prisma.InputJsonValue };
    let completion: AiCompletion;
    try {
      completion = await this.provider.complete({ system: prompt.system, user: extractionUserMessage(text, context), timeoutMs: this.env.AI_TIMEOUT_MS });
    } catch (e) {
      await this.prisma.aIRequest.create({ data: { ...base, latencyMs: Date.now() - started, model: this.provider.model ?? 'mock-1', status: 'FAILED', error: (e as Error).message.slice(0, 2000) } });
      throw e;
    }
    let raw: unknown = null;
    try {
      raw = JSON.parse(completion.text);
    } catch {
      raw = null;
    }
    const result = validateExtraction(raw);
    await this.prisma.aIRequest.create({
      data: {
        ...base,
        latencyMs: Date.now() - started,
        model: completion.model,
        status: raw === null ? 'FAILED' : result.rejected > 0 ? 'PARTIAL' : 'SUCCEEDED',
        output: (raw ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        error: raw === null ? 'Response was not valid JSON' : result.rejected ? `${result.rejected} item(s) rejected by validation` : null,
        inputTokens: completion.inputTokens ?? null,
        outputTokens: completion.outputTokens ?? null,
        costMicroUsd: costMicroUsd(completion.model, completion.inputTokens, completion.outputTokens),
      },
    });
    if (raw === null) throw new AiTransientError('The AI returned something unusable');
    // The collection suggestion (D-056) is validated by the caller against the learner's tree.
    const collections = raw && typeof raw === 'object' && 'collections' in raw ? (raw as { collections: unknown }).collections : null;
    return { items: result.items, rejected: result.rejected, mock: this.provider.isMock, collections };
  }

  /**
   * Layer 4 of duplicate detection (D-054): the AI says which similar entries are the same item.
   * Counts as one AI request. Judgements for ids that were not asked about are dropped.
   */
  async judgeDuplicates(userId: string, term: string, category: string | undefined, candidates: { id: string; term: string; category: string }[], now = new Date()) {
    await this.enforceRateLimit(userId, now);
    const prompt = duplicatePrompt();
    const promptVersionId = await this.promptVersionId(prompt.key, prompt.version, prompt.system);
    const started = Date.now();
    const base = { userId, promptVersionId, provider: this.provider.name, purpose: 'vocabulary.duplicates', input: { term, category: category ?? null, candidates: candidates.length } as Prisma.InputJsonValue };
    let completion: AiCompletion;
    try {
      completion = await this.provider.complete({ system: prompt.system, user: duplicateUserMessage(term, category, candidates), timeoutMs: this.env.AI_TIMEOUT_MS });
    } catch (e) {
      await this.prisma.aIRequest.create({ data: { ...base, latencyMs: Date.now() - started, model: this.provider.model ?? 'mock-1', status: 'FAILED', error: (e as Error).message.slice(0, 2000) } });
      throw new ServiceUnavailableException({ code: 'AI_UNAVAILABLE', message: 'The AI assistant is unavailable right now.' });
    }
    let raw: unknown = null;
    try {
      raw = JSON.parse(completion.text);
    } catch {
      raw = null;
    }
    const parsed = duplicateJudgementSchema.safeParse(raw);
    await this.prisma.aIRequest.create({
      data: {
        ...base,
        latencyMs: Date.now() - started,
        model: completion.model,
        status: parsed.success ? 'SUCCEEDED' : 'FAILED',
        output: (raw ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        error: parsed.success ? null : 'Response did not match the duplicates schema',
        inputTokens: completion.inputTokens ?? null,
        outputTokens: completion.outputTokens ?? null,
        costMicroUsd: costMicroUsd(completion.model, completion.inputTokens, completion.outputTokens),
      },
    });
    if (!parsed.success) throw new HttpException({ code: 'AI_INVALID_RESPONSE', message: 'The AI returned something unusable. Try again.' }, HttpStatus.BAD_GATEWAY);
    const asked = new Set(candidates.map((c) => c.id));
    return new Map(parsed.data.judgements.filter((j) => asked.has(j.id)).map((j) => [j.id, j]));
  }

  /**
   * One step of the learning assistant (D-059): the model's reply and the tool calls it asks for,
   * validated against the tool layer. Counts as one AI request; quota and hourly limit apply.
   */
  async assistantStep(userId: string, input: Parameters<typeof assistantUserMessage>[0], now = new Date()): Promise<AssistantPlan & { requestId: string; mock: boolean }> {
    await this.enforceRateLimit(userId, now);
    const prompt = assistantPrompt();
    const promptVersionId = await this.promptVersionId(prompt.key, prompt.version, prompt.system);
    const started = Date.now();
    const base = {
      userId,
      promptVersionId,
      provider: this.provider.name,
      purpose: input.results === undefined ? 'assistant.plan' : 'assistant.answer',
      input: { length: input.message.length, history: input.history.length, results: input.results !== undefined } as Prisma.InputJsonValue,
    };
    let completion: AiCompletion | null = null;
    let error: string | null = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !completion; attempt++) {
      try {
        completion = await this.provider.complete({ system: prompt.system, user: assistantUserMessage(input), timeoutMs: this.env.AI_TIMEOUT_MS });
      } catch (e) {
        error = (e as Error).message;
        if (!(e instanceof AiTransientError) || attempt === MAX_ATTEMPTS) break;
      }
    }
    if (!completion) {
      await this.prisma.aIRequest.create({ data: { ...base, latencyMs: Date.now() - started, model: this.provider.model ?? 'mock-1', status: 'FAILED', error: error?.slice(0, 2000) ?? null } });
      throw new ServiceUnavailableException({ code: 'AI_UNAVAILABLE', message: 'The AI assistant is unavailable right now.' });
    }
    let raw: unknown = null;
    try {
      raw = JSON.parse(completion.text);
    } catch {
      raw = null;
    }
    const plan = validateAssistantPlan(raw);
    const row = await this.prisma.aIRequest.create({
      data: {
        ...base,
        latencyMs: Date.now() - started,
        model: completion.model,
        status: !plan ? 'FAILED' : plan.rejected.length ? 'PARTIAL' : 'SUCCEEDED',
        output: (raw ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        error: !plan ? 'Response did not match the assistant schema' : plan.rejected.length ? JSON.stringify(plan.rejected).slice(0, 2000) : null,
        inputTokens: completion.inputTokens ?? null,
        outputTokens: completion.outputTokens ?? null,
        costMicroUsd: costMicroUsd(completion.model, completion.inputTokens, completion.outputTokens),
      },
    });
    if (!plan) throw new HttpException({ code: 'AI_INVALID_RESPONSE', message: 'The AI returned something unusable. Try again.' }, HttpStatus.BAD_GATEWAY);
    return { ...plan, requestId: row.id, mock: this.provider.isMock };
  }

  /** Plan quota and hourly limit, for work that will call the AI later (a capture). */
  assertCanUseAi(userId: string, now = new Date()) {
    return this.enforceRateLimit(userId, now);
  }

  private async enforceRateLimit(userId: string, now: Date) {
    await this.billing.assertCanUseAi(userId, now);
    const since = new Date(now.getTime() - 60 * 60 * 1000);
    const used = await this.prisma.aIRequest.count({ where: { userId, createdAt: { gte: since } } });
    if (used >= this.env.AI_RATE_LIMIT_PER_HOUR) {
      throw new HttpException({ code: 'AI_RATE_LIMITED', message: 'You’ve used the AI assistant a lot this hour. Try again later.' }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /** The DB row for a prompt version, created on first use (the template text is stored for audit). */
  private async promptVersionId(key: string, version: number, template: string): Promise<string> {
    const cacheKey = `${key}@${version}`;
    const cached = this.promptIds.get(cacheKey);
    if (cached) return cached;
    const row = await this.prisma.aIPromptVersion.upsert({ where: { key_version: { key, version } }, create: { key, version, template }, update: {} });
    this.promptIds.set(cacheKey, row.id);
    return row.id;
  }
}
