import type {
  CycleKind as DbCycleKind,
  CycleStartReason as DbReason,
  CycleStatus as DbCycleStatus,
  EntryEventType,
  EntryStatus as DbEntryStatus,
  LearningCycle,
  ReviewKind as DbReviewKind,
  ReviewOutcome as DbOutcome,
  ReviewSchedule,
} from '@prisma/client';
import type {
  CycleKind,
  CycleStartReason,
  CycleState,
  CycleStatus,
  EngineEventType,
  EntryStatus,
  LocalDate,
  PendingReview,
  ReviewKind,
  ReviewOutcome,
} from '@vocab/learning-engine';

/**
 * Translation between the pure engine's vocabulary (lowercase strings, ISO
 * local dates) and the database's enums and DATE columns. Postgres DATE values
 * arrive from Prisma as Date objects at UTC midnight.
 */

export const toDbDate = (d: LocalDate): Date => new Date(`${d}T00:00:00.000Z`);
export const fromDbDate = (d: Date): LocalDate => d.toISOString().slice(0, 10);

const up = <T extends string>(s: string) => s.toUpperCase() as T;
const down = <T extends string>(s: string) => s.toLowerCase() as T;

export const entryStatusToDb = (s: EntryStatus): DbEntryStatus => up(s);
export const entryStatusFromDb = (s: DbEntryStatus): EntryStatus => down(s);
export const cycleKindToDb = (k: CycleKind): DbCycleKind => up(k);
export const cycleKindFromDb = (k: DbCycleKind): CycleKind => down(k);
export const cycleStatusToDb = (s: CycleStatus): DbCycleStatus => up(s);
export const cycleStatusFromDb = (s: DbCycleStatus): CycleStatus => down(s);
export const reasonToDb = (r: CycleStartReason): DbReason => up(r);
export const reasonFromDb = (r: DbReason): CycleStartReason => down(r);
export const reviewKindToDb = (k: ReviewKind): DbReviewKind => up(k);
export const reviewKindFromDb = (k: DbReviewKind): ReviewKind => down(k);
export const outcomeToDb = (o: ReviewOutcome): DbOutcome => up(o);
export const outcomeFromDb = (o: DbOutcome): ReviewOutcome => down(o);
export const eventTypeToDb = (t: EngineEventType): EntryEventType => up(t);

export function cycleFromDb(c: LearningCycle): CycleState {
  return {
    id: c.id,
    kind: cycleKindFromDb(c.kind),
    sequence: c.sequence,
    startedOn: fromDbDate(c.startedOn),
    status: cycleStatusFromDb(c.status),
    completedStages: c.completedStages,
    isRecovery: c.isRecovery,
    reason: reasonFromDb(c.reason),
  };
}

export function pendingFromDb(s: ReviewSchedule): PendingReview {
  return {
    cycleId: s.cycleId,
    stage: s.stage,
    kind: reviewKindFromDb(s.kind),
    targetOn: fromDbDate(s.targetOn),
    dueOn: fromDbDate(s.dueOn),
  };
}
