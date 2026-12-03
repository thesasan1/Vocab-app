import { z } from 'zod';

/**
 * Environment configuration, validated once at startup. The process refuses to
 * boot with an invalid configuration instead of failing later at runtime.
 * Optional integrations (AI, push, email) are validated as a group: either fully
 * configured or explicitly in a development/mock mode.
 */
const secret = z.string().min(32, 'must be at least 32 characters');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    /** `json` = one JSON object per log line (default in production), `pretty` = Nest's coloured output. */
    LOG_FORMAT: z.enum(['json', 'pretty']).optional(),
    DATABASE_URL: z.string().url().refine((u) => u.startsWith('postgres'), 'must be a PostgreSQL URL'),
    REDIS_URL: z.string().url().optional(),
    WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** Requests per minute per client on sensitive auth endpoints. */
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(300),
    /**
     * Number of reverse proxies in front of the API whose X-Forwarded-For is trusted
     * (the web app's /api/v1 proxy counts as one). 0 = use the socket address.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** `none` turns the AI assistant off (it answers AI_UNAVAILABLE); `mock` is for development only. */
    /** Unset: `openrouter` when OPENROUTER_API_KEY is set, otherwise `mock` (resolved in loadEnv). */
    AI_PROVIDER: z.enum(['none', 'mock', 'openai', 'openrouter']).default('mock'),
    OPENAI_API_KEY: z.string().optional(),
    /** OpenRouter key (https://openrouter.ai/keys); used when AI_PROVIDER=openrouter (D-039). */
    OPENROUTER_API_KEY: z.string().optional(),
    /** OpenRouter model; `openrouter/free` routes to a free model with JSON output. Any id works, e.g. google/gemma-4-31b-it:free. */
    OPENROUTER_MODEL: z.string().default('openrouter/free'),
    /** Model for the OpenAI adapter (any chat model that supports JSON output). */
    AI_MODEL: z.string().default('gpt-4o-mini'),
    /** Optional OpenAI-compatible endpoint (e.g. a proxy or Azure-style gateway). */
    AI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(20_000),
    /** AI generations per user per hour (counted in the database, so it holds across instances). */
    /** Run the once-a-minute reminder scheduler in this process (turn off on extra API replicas if you like; it's safe either way). */
    REMINDER_SCHEDULER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
    /** Run the background job worker (capture extraction) in this process. Safe on several replicas: jobs are claimed with SKIP LOCKED (D-051). */
    JOB_WORKER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
    /** Where uploaded files are kept (D-057): a directory (`local`, mount a volume in production) or `memory` for tests. */
    STORAGE_DRIVER: z.enum(['local', 'memory']).default('local'),
    STORAGE_DIR: z.string().min(1).default('./storage'),
    /** Request header carrying the visitor's country from a trusted edge proxy (D-048); the client IP is looked up when it is missing. */
    GEO_COUNTRY_HEADER: z.string().min(1).default('cf-ipcountry'),
    AI_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).default(60),
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
    EMAIL_PROVIDER: z.enum(['console', 'smtp']).default('console'),
    SMTP_URL: z.string().optional(),
    EMAIL_FROM: z.string().default('Vocab <no-reply@example.com>'),
    /** Development/test only: console-mode emails are also appended to this file as JSON lines (E2E reads links from it). */
    MAIL_OUTBOX_FILE: z.string().optional(),
    /** Optional Slack/Discord-compatible incoming webhook for operator alerts (D-035). */
    ALERT_WEBHOOK_URL: z.string().url().optional(),
    /** Label in alert messages, e.g. production or staging. Defaults to NODE_ENV. */
    ALERT_ENV_NAME: z.string().max(40).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.AI_PROVIDER === 'openai' && !env.OPENAI_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['OPENAI_API_KEY'], message: 'required when AI_PROVIDER=openai' });
    }
    if (env.AI_PROVIDER === 'openrouter' && !env.OPENROUTER_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['OPENROUTER_API_KEY'], message: 'required when AI_PROVIDER=openrouter' });
    }
    if (env.EMAIL_PROVIDER === 'smtp' && !env.SMTP_URL) {
      ctx.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'required when EMAIL_PROVIDER=smtp' });
    }
    if (env.NODE_ENV === 'production') {
      if (env.AI_PROVIDER === 'mock') ctx.addIssue({ code: 'custom', path: ['AI_PROVIDER'], message: 'mock AI is not allowed in production (use openrouter, openai or none)' });
      if (env.MAIL_OUTBOX_FILE) ctx.addIssue({ code: 'custom', path: ['MAIL_OUTBOX_FILE'], message: 'not allowed in production' });
      if (env.EMAIL_PROVIDER === 'console') ctx.addIssue({ code: 'custom', path: ['EMAIL_PROVIDER'], message: 'console email is not allowed in production' });
      if (!env.REDIS_URL) ctx.addIssue({ code: 'custom', path: ['REDIS_URL'], message: 'required in production' });
    }
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['JWT_REFRESH_SECRET'], message: 'must differ from JWT_ACCESS_SECRET' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export class InvalidEnvironmentError extends Error {}

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const cleaned: Record<string, string | undefined> = Object.fromEntries(Object.entries(source).map(([k, v]) => [k, v === '' ? undefined : v?.trim()]));
  // Setting only the OpenRouter key and a model name is enough: the provider and model follow from them.
  // "OpenRouter" or "OPENROUTER" in a hand-written .env means the same provider.
  if (cleaned.AI_PROVIDER) cleaned.AI_PROVIDER = cleaned.AI_PROVIDER.replace(/^["']|["']$/g, '').toLowerCase();
  // A real key beats the development mock (older .env files still say AI_PROVIDER=mock).
  if ((!cleaned.AI_PROVIDER || cleaned.AI_PROVIDER === 'mock') && cleaned.OPENROUTER_API_KEY) cleaned.AI_PROVIDER = 'openrouter';
  // The model may be written in AI_MODEL too; OpenRouter ids always contain "/", so an OpenAI name like gpt-4o-mini is ignored.
  const routerModelUnset = !cleaned.OPENROUTER_MODEL || cleaned.OPENROUTER_MODEL === 'openrouter/free';
  if (cleaned.AI_PROVIDER === 'openrouter' && routerModelUnset && cleaned.AI_MODEL?.includes('/')) cleaned.OPENROUTER_MODEL = cleaned.AI_MODEL;
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    // Never print values: they may be secrets.
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new InvalidEnvironmentError(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
