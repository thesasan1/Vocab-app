import { z } from 'zod';

/** Request schemas for review and archive endpoints (AGENTS.md §8–§12, §22). */

export const REVIEW_OUTCOMES = ['remembered', 'difficult', 'forgotten'] as const;

export const submitReviewSchema = z
  .object({
    outcome: z.enum(REVIEW_OUTCOMES),
    sessionId: z.string().uuid().optional(),
  })
  .strict();
export type SubmitReviewBody = z.infer<typeof submitReviewSchema>;

/** Client-generated per answer (a UUID is ideal); retries must reuse it. */
export const idempotencyKeySchema = z
  .string()
  .min(8, 'Idempotency-Key must be 8–100 characters')
  .max(100, 'Idempotency-Key must be 8–100 characters')
  .regex(/^[A-Za-z0-9_-]+$/, 'Idempotency-Key may contain letters, digits, - and _');

/** Mastery confirmation evidence (§9.2): every check must be true and a new sentence given. */
export const masteryEvidenceSchema = z
  .object({
    meaningRecalled: z.boolean(),
    structureUnderstood: z.boolean(),
    exampleSentence: z.string().trim().min(3).max(1000),
    usageDemonstrated: z.boolean(),
  })
  .strict();
export type MasteryEvidenceBody = z.infer<typeof masteryEvidenceSchema>;

export const reviewHistoryQuerySchema = z
  .object({
    entryId: z.string().uuid().optional(),
    outcome: z.enum(REVIEW_OUTCOMES).optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ReviewHistoryQuery = z.infer<typeof reviewHistoryQuerySchema>;

/** A browser PushSubscription as sent by the web app (PushSubscription.toJSON()). */
export const pushSubscriptionSchema = z
  .object({
    endpoint: z.string().url().max(2000).refine((u) => u.startsWith('https://'), 'Push endpoint must be https'),
    keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(100) }),
  })
  .passthrough();
export type PushSubscriptionBody = z.infer<typeof pushSubscriptionSchema>;

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url().max(2000) }).strict();
