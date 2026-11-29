import type { LocalDate } from './dates.js';

/**
 * Persisted entry statuses. "Review Due" from the spec is not persisted: it is
 * derived from the pending review's due date (see `effectiveStatus`), so a
 * status can never drift out of sync with the clock.
 */
export type EntryStatus = 'new' | 'learning' | 'difficult' | 'mastered' | 'archived' | 'reactivated';
export type DisplayStatus = EntryStatus | 'review_due';

export type ReviewOutcome = 'remembered' | 'difficult' | 'forgotten';
export type CycleKind = 'active' | 'archive';

/**
 * - in_progress: the cycle has a pending review.
 * - completed: every stage was recalled (active: mastery eligible; archive: retention completed).
 * - closed_forgotten: the item was forgotten; a new recovery cycle replaced it.
 */
export type CycleStatus = 'in_progress' | 'completed' | 'closed_forgotten';

export type CycleStartReason = 'initial' | 'forgotten_active' | 'forgotten_archive' | 'mastery_confirmed';

export interface CycleState {
  id: string;
  kind: CycleKind;
  /** 1-based sequence among cycles of the same kind for this entry. */
  sequence: number;
  startedOn: LocalDate;
  status: CycleStatus;
  /** Number of stages successfully recalled in this cycle. */
  completedStages: number;
  /** Active cycles started because the item was forgotten. */
  isRecovery: boolean;
  reason: CycleStartReason;
}

export type ReviewKind = 'stage' | 'reinforcement';

export interface PendingReview {
  cycleId: string;
  /** 1-based stage number within the cycle. */
  stage: number;
  kind: ReviewKind;
  /** The original target date of the stage. Preserved through reinforcements. */
  targetOn: LocalDate;
  /** When the review is actually due. */
  dueOn: LocalDate;
}

export interface NewCycle {
  kind: CycleKind;
  sequence: number;
  startedOn: LocalDate;
  isRecovery: boolean;
  reason: CycleStartReason;
}

export interface NextReview {
  /** `current`: the reviewed cycle; `new`: the cycle in `newCycle`. */
  cycle: 'current' | 'new';
  stage: number;
  kind: ReviewKind;
  targetOn: LocalDate;
  dueOn: LocalDate;
}

export type EngineEventType =
  | 'cycle_started'
  | 'review_recorded'
  | 'stage_advanced'
  | 'reinforcement_scheduled'
  | 'cycle_completed'
  | 'mastery_eligible'
  | 'mastery_confirmed'
  | 'archived'
  | 'archive_retention_completed'
  | 'cycle_closed_forgotten'
  | 'archive_reactivated'
  | 'recovery_cycle_started'
  | 'status_changed';

export interface EngineEvent {
  type: EngineEventType;
  /** Which cycle the event belongs to. */
  cycle: 'current' | 'new';
  data: Record<string, string | number | boolean | null>;
}

export interface ReviewAttemptRecord {
  cycleKind: CycleKind;
  cycleSequence: number;
  stage: number;
  reviewKind: ReviewKind;
  outcome: ReviewOutcome;
  targetOn: LocalDate;
  dueOn: LocalDate;
  reviewedOn: LocalDate;
  reviewedAt: Date;
  daysOverdue: number;
}

export interface ReviewTransition {
  attempt: ReviewAttemptRecord;
  cycleUpdate: Pick<CycleState, 'status' | 'completedStages'> & { closedOn: LocalDate | null };
  newCycle: NewCycle | null;
  nextReview: NextReview | null;
  previousStatus: EntryStatus;
  entryStatus: EntryStatus;
  masteryEligibleOn: LocalDate | null;
  events: EngineEvent[];
}

export interface MasteryEvidence {
  meaningRecalled: boolean;
  structureUnderstood: boolean;
  /** A new sentence the user produced. */
  exampleSentence: string;
  usageDemonstrated: boolean;
}
