/**
 * Central scheduling policy. All intervals in the product spec live here so they
 * can be changed in one place (AGENTS.md §8.2: "These intervals should be
 * configurable centrally").
 */

export type Offset = { unit: 'day'; amount: number } | { unit: 'month'; amount: number };

export interface SchedulingPolicy {
  /** Active learning stages as offsets from the start of the learning cycle. */
  activeStages: readonly Offset[];
  /** Archive retention stages as offsets from the start of the archive cycle. */
  archiveStages: readonly Offset[];
  /** Days until reinforcement after a Difficult outcome in active learning. */
  activeDifficultRetryDays: number;
  /** Days until reinforcement after a Difficult outcome in archive retention. */
  archiveDifficultRetryDays: number;
  /**
   * Minimum number of days between a review and the next scheduled review.
   * Protects against late reviews causing a cascade of instantly-due stages.
   */
  minimumGapDays: number;
}

export const DEFAULT_POLICY: SchedulingPolicy = Object.freeze({
  activeStages: Object.freeze([
    { unit: 'day', amount: 1 },
    { unit: 'day', amount: 3 },
    { unit: 'day', amount: 7 },
    { unit: 'day', amount: 14 },
    { unit: 'day', amount: 30 },
  ] as const),
  archiveStages: Object.freeze([
    { unit: 'day', amount: 7 },
    { unit: 'month', amount: 1 },
    { unit: 'month', amount: 3 },
    { unit: 'month', amount: 6 },
  ] as const),
  activeDifficultRetryDays: 1,
  archiveDifficultRetryDays: 7,
  minimumGapDays: 1,
}) as SchedulingPolicy;

export function validatePolicy(policy: SchedulingPolicy): void {
  const check = (stages: readonly Offset[], name: string) => {
    if (stages.length === 0) throw new RangeError(`${name} must not be empty`);
    for (const s of stages) {
      if (!Number.isInteger(s.amount) || s.amount <= 0) {
        throw new RangeError(`${name} offsets must be positive integers`);
      }
    }
  };
  check(policy.activeStages, 'activeStages');
  check(policy.archiveStages, 'archiveStages');
  for (const k of ['activeDifficultRetryDays', 'archiveDifficultRetryDays', 'minimumGapDays'] as const) {
    if (!Number.isInteger(policy[k]) || policy[k] < 1) throw new RangeError(`${k} must be a positive integer`);
  }
}
