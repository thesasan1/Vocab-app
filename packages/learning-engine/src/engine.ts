import {
  addDays,
  addMonths,
  compareLocalDates,
  daysBetween,
  maxLocalDate,
  toLocalDate,
  type LocalDate,
} from './dates.js';
import { LearningEngineError } from './errors.js';
import { DEFAULT_POLICY, type Offset, type SchedulingPolicy } from './policy.js';
import type {
  CycleKind,
  CycleState,
  DisplayStatus,
  EngineEvent,
  EntryStatus,
  MasteryEvidence,
  NewCycle,
  NextReview,
  PendingReview,
  ReviewOutcome,
  ReviewTransition,
} from './types.js';

/**
 * The learning engine is a set of pure functions. Given the current state of a
 * single entry's open cycle and pending review, it returns a description of
 * everything that must be persisted. It never mutates input and never reads the
 * clock: callers pass `reviewedAt` explicitly (server time, never client time).
 *
 * The persistence layer is responsible for applying a transition atomically in
 * one database transaction and for idempotency of the request.
 */

function applyOffset(start: LocalDate, offset: Offset): LocalDate {
  return offset.unit === 'day' ? addDays(start, offset.amount) : addMonths(start, offset.amount);
}

export function stagesFor(kind: CycleKind, policy: SchedulingPolicy = DEFAULT_POLICY): readonly Offset[] {
  return kind === 'active' ? policy.activeStages : policy.archiveStages;
}

/** Target date of a 1-based stage, measured from the start of its cycle. */
export function stageTargetDate(
  kind: CycleKind,
  startedOn: LocalDate,
  stage: number,
  policy: SchedulingPolicy = DEFAULT_POLICY,
): LocalDate {
  const stages = stagesFor(kind, policy);
  const offset = stages[stage - 1];
  if (!offset || !Number.isInteger(stage)) {
    throw new LearningEngineError('INVALID_STAGE', `Stage ${stage} does not exist for ${kind} cycles`);
  }
  return applyOffset(startedOn, offset);
}

function inProgressStatus(cycle: Pick<CycleState, 'isRecovery'>): EntryStatus {
  return cycle.isRecovery ? 'reactivated' : 'learning';
}

/** Start the first learning cycle for a newly created entry. */
export function startInitialCycle(params: {
  createdAt: Date;
  timezone: string;
  policy?: SchedulingPolicy;
}): { cycle: NewCycle; firstReview: NextReview; entryStatus: EntryStatus; events: EngineEvent[] } {
  const policy = params.policy ?? DEFAULT_POLICY;
  const startedOn = toLocalDate(params.createdAt, params.timezone);
  const target = stageTargetDate('active', startedOn, 1, policy);
  return {
    cycle: { kind: 'active', sequence: 1, startedOn, isRecovery: false, reason: 'initial' },
    firstReview: { cycle: 'new', stage: 1, kind: 'stage', targetOn: target, dueOn: target },
    entryStatus: 'new',
    events: [{ type: 'cycle_started', cycle: 'new', data: { kind: 'active', sequence: 1, startedOn, reason: 'initial' } }],
  };
}

export interface ApplyReviewInput {
  entryStatus: EntryStatus;
  cycle: CycleState;
  pending: PendingReview;
  outcome: ReviewOutcome;
  /** Server time of the review. */
  reviewedAt: Date;
  timezone: string;
  /** How many active cycles the entry already has (to number a recovery cycle). */
  activeCycleCount: number;
  policy?: SchedulingPolicy;
}

export function applyReview(input: ApplyReviewInput): ReviewTransition {
  const policy = input.policy ?? DEFAULT_POLICY;
  const { cycle, pending, outcome } = input;

  if (pending.cycleId !== cycle.id) {
    throw new LearningEngineError('CYCLE_MISMATCH', 'Pending review does not belong to the given cycle');
  }
  if (cycle.status !== 'in_progress') {
    throw new LearningEngineError('CYCLE_NOT_IN_PROGRESS', `Cycle is ${cycle.status}`);
  }
  const stages = stagesFor(cycle.kind, policy);
  if (pending.stage < 1 || pending.stage > stages.length || pending.stage !== cycle.completedStages + 1) {
    throw new LearningEngineError(
      'INVALID_STAGE',
      `Pending stage ${pending.stage} is inconsistent with ${cycle.completedStages} completed stages`,
    );
  }

  const reviewedOn = toLocalDate(input.reviewedAt, input.timezone);
  if (compareLocalDates(reviewedOn, cycle.startedOn) < 0) {
    throw new LearningEngineError('REVIEW_BEFORE_CYCLE_START', 'Review date precedes the cycle start');
  }
  if (compareLocalDates(reviewedOn, pending.dueOn) < 0) {
    throw new LearningEngineError('REVIEW_NOT_DUE', `Review is due on ${pending.dueOn}`);
  }

  const events: EngineEvent[] = [];
  const attempt = {
    cycleKind: cycle.kind,
    cycleSequence: cycle.sequence,
    stage: pending.stage,
    reviewKind: pending.kind,
    outcome,
    targetOn: pending.targetOn,
    dueOn: pending.dueOn,
    reviewedOn,
    reviewedAt: input.reviewedAt,
    daysOverdue: Math.max(0, daysBetween(pending.dueOn, reviewedOn)),
  };
  events.push({
    type: 'review_recorded',
    cycle: 'current',
    data: { kind: cycle.kind, stage: pending.stage, reviewKind: pending.kind, outcome, reviewedOn },
  });

  const earliestNext = addDays(reviewedOn, policy.minimumGapDays);
  let cycleUpdate: ReviewTransition['cycleUpdate'] = {
    status: 'in_progress',
    completedStages: cycle.completedStages,
    closedOn: null,
  };
  let newCycle: NewCycle | null = null;
  let nextReview: NextReview | null = null;
  let entryStatus: EntryStatus;
  let masteryEligibleOn: LocalDate | null = null;

  if (outcome === 'remembered') {
    const completedStages = pending.stage;
    if (completedStages === stages.length) {
      cycleUpdate = { status: 'completed', completedStages, closedOn: reviewedOn };
      events.push({ type: 'cycle_completed', cycle: 'current', data: { kind: cycle.kind, sequence: cycle.sequence } });
      if (cycle.kind === 'active') {
        entryStatus = 'mastered';
        masteryEligibleOn = reviewedOn;
        events.push({ type: 'mastery_eligible', cycle: 'current', data: { eligibleOn: reviewedOn } });
      } else {
        entryStatus = 'archived';
        events.push({ type: 'archive_retention_completed', cycle: 'current', data: { sequence: cycle.sequence } });
      }
    } else {
      cycleUpdate = { status: 'in_progress', completedStages, closedOn: null };
      const nextStage = completedStages + 1;
      const targetOn = stageTargetDate(cycle.kind, cycle.startedOn, nextStage, policy);
      nextReview = { cycle: 'current', stage: nextStage, kind: 'stage', targetOn, dueOn: maxLocalDate(targetOn, earliestNext) };
      entryStatus = cycle.kind === 'archive' ? 'archived' : inProgressStatus(cycle);
      events.push({ type: 'stage_advanced', cycle: 'current', data: { from: pending.stage, to: nextStage } });
    }
  } else if (outcome === 'difficult') {
    const retry = cycle.kind === 'active' ? policy.activeDifficultRetryDays : policy.archiveDifficultRetryDays;
    const dueOn = addDays(reviewedOn, Math.max(retry, policy.minimumGapDays));
    // The stage is not completed; the original target date is preserved.
    nextReview = { cycle: 'current', stage: pending.stage, kind: 'reinforcement', targetOn: pending.targetOn, dueOn };
    entryStatus = cycle.kind === 'archive' ? 'archived' : 'difficult';
    events.push({ type: 'reinforcement_scheduled', cycle: 'current', data: { stage: pending.stage, dueOn } });
  } else {
    // Forgotten: close the cycle (history intact) and start a recovery cycle.
    cycleUpdate = { status: 'closed_forgotten', completedStages: cycle.completedStages, closedOn: reviewedOn };
    events.push({ type: 'cycle_closed_forgotten', cycle: 'current', data: { kind: cycle.kind, sequence: cycle.sequence } });
    if (cycle.kind === 'archive') {
      events.push({ type: 'archive_reactivated', cycle: 'current', data: { archiveSequence: cycle.sequence, stage: pending.stage } });
    }
    const sequence = input.activeCycleCount + 1;
    newCycle = {
      kind: 'active',
      sequence,
      startedOn: reviewedOn,
      isRecovery: true,
      reason: cycle.kind === 'archive' ? 'forgotten_archive' : 'forgotten_active',
    };
    const targetOn = stageTargetDate('active', reviewedOn, 1, policy);
    nextReview = { cycle: 'new', stage: 1, kind: 'stage', targetOn, dueOn: targetOn };
    entryStatus = 'reactivated';
    events.push({ type: 'cycle_started', cycle: 'new', data: { kind: 'active', sequence, startedOn: reviewedOn, reason: newCycle.reason } });
    events.push({ type: 'recovery_cycle_started', cycle: 'new', data: { sequence } });
  }

  if (entryStatus !== input.entryStatus) {
    events.push({ type: 'status_changed', cycle: newCycle ? 'new' : 'current', data: { from: input.entryStatus, to: entryStatus } });
  }

  return {
    attempt,
    cycleUpdate,
    newCycle,
    nextReview,
    previousStatus: input.entryStatus,
    entryStatus,
    masteryEligibleOn,
    events,
  };
}

export interface MasteryCheck {
  satisfied: boolean;
  missing: Array<keyof MasteryEvidence>;
}

/** AGENTS.md §9: all four mastery criteria must be demonstrated. */
export function checkMasteryEvidence(evidence: MasteryEvidence): MasteryCheck {
  const missing: Array<keyof MasteryEvidence> = [];
  if (!evidence.meaningRecalled) missing.push('meaningRecalled');
  if (!evidence.structureUnderstood) missing.push('structureUnderstood');
  if (evidence.exampleSentence.trim().split(/\s+/).filter(Boolean).length < 3) missing.push('exampleSentence');
  if (!evidence.usageDemonstrated) missing.push('usageDemonstrated');
  return { satisfied: missing.length === 0, missing };
}

/**
 * Confirm mastery and move the entry into Archive with a new, independent
 * archive retention cycle. Only allowed once an active cycle has completed.
 */
export function confirmMastery(params: {
  entryStatus: EntryStatus;
  completedActiveCycle: Pick<CycleState, 'kind' | 'status'>;
  evidence: MasteryEvidence;
  confirmedAt: Date;
  timezone: string;
  archiveCycleCount: number;
  policy?: SchedulingPolicy;
}): { newCycle: NewCycle; firstReview: NextReview; entryStatus: EntryStatus; confirmedOn: LocalDate; events: EngineEvent[] } {
  const policy = params.policy ?? DEFAULT_POLICY;
  if (params.entryStatus !== 'mastered') {
    throw new LearningEngineError('INVALID_STATUS_TRANSITION', `Cannot archive an entry with status ${params.entryStatus}`);
  }
  if (params.completedActiveCycle.kind !== 'active' || params.completedActiveCycle.status !== 'completed') {
    throw new LearningEngineError('INVALID_STATUS_TRANSITION', 'Mastery requires a completed active learning cycle');
  }
  const check = checkMasteryEvidence(params.evidence);
  if (!check.satisfied) {
    throw new LearningEngineError('MASTERY_CRITERIA_NOT_MET', `Missing mastery criteria: ${check.missing.join(', ')}`);
  }
  const confirmedOn = toLocalDate(params.confirmedAt, params.timezone);
  const sequence = params.archiveCycleCount + 1;
  const targetOn = stageTargetDate('archive', confirmedOn, 1, policy);
  return {
    newCycle: { kind: 'archive', sequence, startedOn: confirmedOn, isRecovery: false, reason: 'mastery_confirmed' },
    firstReview: { cycle: 'new', stage: 1, kind: 'stage', targetOn, dueOn: targetOn },
    entryStatus: 'archived',
    confirmedOn,
    events: [
      { type: 'mastery_confirmed', cycle: 'new', data: { confirmedOn } },
      { type: 'archived', cycle: 'new', data: { archiveSequence: sequence } },
      { type: 'cycle_started', cycle: 'new', data: { kind: 'archive', sequence, startedOn: confirmedOn, reason: 'mastery_confirmed' } },
      { type: 'status_changed', cycle: 'new', data: { from: 'mastered', to: 'archived' } },
    ],
  };
}

/** The status to display: persisted status, or Review Due when a review is due. */
export function effectiveStatus(status: EntryStatus, pending: Pick<PendingReview, 'dueOn'> | null, today: LocalDate): DisplayStatus {
  if (pending && compareLocalDates(pending.dueOn, today) <= 0 && (status === 'learning' || status === 'new')) {
    return 'review_due';
  }
  return status;
}
