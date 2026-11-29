import { describe, expect, it } from 'vitest';
import { addDays, type LocalDate } from './dates.js';
import { applyReview, checkMasteryEvidence, confirmMastery, effectiveStatus, stageTargetDate, startInitialCycle } from './engine.js';
import { LearningEngineError } from './errors.js';
import type { CycleState, EntryStatus, PendingReview, ReviewAttemptRecord, ReviewOutcome } from './types.js';

const TZ = 'UTC';
const at = (d: LocalDate, time = '10:00:00') => new Date(`${d}T${time}Z`);

const GOOD_EVIDENCE = {
  meaningRecalled: true,
  structureUnderstood: true,
  exampleSentence: 'We carried out the experiment twice.',
  usageDemonstrated: true,
};

/**
 * In-memory simulator mirroring how the persistence layer applies transitions.
 * History is append-only: cycles are never removed and attempts only appended.
 */
class Sim {
  status: EntryStatus = 'new';
  cycles: CycleState[] = [];
  attempts: ReviewAttemptRecord[] = [];
  events: string[] = [];
  pending: PendingReview | null = null;
  private nextId = 1;

  constructor(createdOn: LocalDate) {
    const r = startInitialCycle({ createdAt: at(createdOn), timezone: TZ });
    const id = this.addCycle(r.cycle);
    this.pending = { cycleId: id, ...pick(r.firstReview) };
    this.status = r.entryStatus;
    this.events.push(...r.events.map((e) => e.type));
  }

  private addCycle(c: Omit<CycleState, 'id' | 'status' | 'completedStages'>): string {
    const id = `c${this.nextId++}`;
    this.cycles.push({ ...c, id, status: 'in_progress', completedStages: 0 });
    return id;
  }

  get current(): CycleState {
    const c = this.cycles.find((x) => x.id === this.pending?.cycleId);
    if (!c) throw new Error('no current cycle');
    return c;
  }

  review(outcome: ReviewOutcome, on?: LocalDate) {
    if (!this.pending) throw new Error('nothing pending');
    const cycle = this.current;
    const t = applyReview({
      entryStatus: this.status,
      cycle,
      pending: this.pending,
      outcome,
      reviewedAt: at(on ?? this.pending.dueOn),
      timezone: TZ,
      activeCycleCount: this.cycles.filter((c) => c.kind === 'active').length,
    });
    this.attempts.push(t.attempt);
    Object.assign(cycle, { status: t.cycleUpdate.status, completedStages: t.cycleUpdate.completedStages });
    let newId: string | null = null;
    if (t.newCycle) newId = this.addCycle(t.newCycle);
    this.pending = t.nextReview
      ? { cycleId: t.nextReview.cycle === 'new' ? newId! : cycle.id, ...pick(t.nextReview) }
      : null;
    this.status = t.entryStatus;
    this.events.push(...t.events.map((e) => e.type));
    return t;
  }

  confirm(on: LocalDate) {
    const lastActive = [...this.cycles].reverse().find((c) => c.kind === 'active')!;
    const r = confirmMastery({
      entryStatus: this.status,
      completedActiveCycle: lastActive,
      evidence: GOOD_EVIDENCE,
      confirmedAt: at(on),
      timezone: TZ,
      archiveCycleCount: this.cycles.filter((c) => c.kind === 'archive').length,
    });
    const id = this.addCycle(r.newCycle);
    this.pending = { cycleId: id, ...pick(r.firstReview) };
    this.status = r.entryStatus;
    this.events.push(...r.events.map((e) => e.type));
    return r;
  }

  completeActive() {
    while (this.pending && this.current.kind === 'active') this.review('remembered');
  }
}

function pick(r: { stage: number; kind: PendingReview['kind']; targetOn: LocalDate; dueOn: LocalDate }) {
  return { stage: r.stage, kind: r.kind, targetOn: r.targetOn, dueOn: r.dueOn };
}

describe('active learning schedule', () => {
  it('schedules Day 1/3/7/14/30 from the cycle start, not from the previous review', () => {
    const s = new Sim('2026-01-10');
    const dues: string[] = [];
    while (s.pending) {
      dues.push(s.pending.dueOn);
      s.review('remembered');
    }
    expect(dues).toEqual(['2026-01-11', '2026-01-13', '2026-01-17', '2026-01-24', '2026-02-09']);
    expect(s.status).toBe('mastered');
    expect(s.cycles[0]!.status).toBe('completed');
    expect(s.events).toContain('mastery_eligible');
  });

  it('uses the user timezone to determine the cycle start day', () => {
    const r = startInitialCycle({ createdAt: new Date('2026-01-10T21:00:00Z'), timezone: 'Asia/Tehran' });
    expect(r.cycle.startedOn).toBe('2026-01-11');
    expect(r.firstReview.dueOn).toBe('2026-01-12');
  });

  it('never schedules the next stage on or before the review day after a late review', () => {
    const s = new Sim('2026-01-10');
    s.review('remembered', '2026-01-20'); // Day 1 reviewed 9 days late; Day 3 target already past
    expect(s.pending!.targetOn).toBe('2026-01-13');
    expect(s.pending!.dueOn).toBe('2026-01-21');
    expect(s.attempts[0]!.daysOverdue).toBe(9);
  });

  it('keeps each entry on an independent schedule', () => {
    const a = new Sim('2026-01-01');
    const b = new Sim('2026-01-05');
    a.review('remembered');
    expect(a.pending!.dueOn).toBe('2026-01-04');
    expect(b.pending!.dueOn).toBe('2026-01-06');
  });
});

describe('difficult outcome', () => {
  it('schedules a reinforcement after 1 day without completing the stage, preserving the target', () => {
    const s = new Sim('2026-01-10');
    s.review('remembered'); // day 1
    const t = s.review('difficult'); // day 3 -> difficult on 01-13
    expect(t.cycleUpdate.completedStages).toBe(1);
    expect(s.status).toBe('difficult');
    expect(s.pending).toMatchObject({ stage: 2, kind: 'reinforcement', targetOn: '2026-01-13', dueOn: '2026-01-14' });
    s.review('remembered'); // reinforcement recalled
    expect(s.status).toBe('learning');
    expect(s.pending).toMatchObject({ stage: 3, kind: 'stage', dueOn: '2026-01-17' });
    expect(s.attempts.map((x) => x.outcome)).toEqual(['remembered', 'difficult', 'remembered']);
  });

  it('can be difficult repeatedly without advancing', () => {
    const s = new Sim('2026-01-10');
    s.review('difficult');
    s.review('difficult');
    expect(s.current.completedStages).toBe(0);
    expect(s.pending).toMatchObject({ stage: 1, kind: 'reinforcement', dueOn: '2026-01-13' });
  });
});

describe('forgotten outcome and recovery cycles', () => {
  it('closes the cycle and starts a new recovery cycle with history intact', () => {
    const s = new Sim('2026-01-10');
    s.review('remembered');
    s.review('remembered');
    const t = s.review('forgotten'); // day 7 on 01-17
    expect(t.cycleUpdate.status).toBe('closed_forgotten');
    expect(s.cycles).toHaveLength(2);
    expect(s.cycles[0]).toMatchObject({ status: 'closed_forgotten', completedStages: 2 });
    expect(s.cycles[1]).toMatchObject({ kind: 'active', sequence: 2, isRecovery: true, startedOn: '2026-01-17', reason: 'forgotten_active' });
    expect(s.status).toBe('reactivated');
    expect(s.pending).toMatchObject({ stage: 1, dueOn: '2026-01-18' });
    expect(s.attempts).toHaveLength(3);
    expect(s.events).toContain('recovery_cycle_started');
  });

  it('requires a full recovery cycle and mastery confirmation again', () => {
    const s = new Sim('2026-01-10');
    s.review('forgotten');
    s.completeActive();
    expect(s.status).toBe('mastered');
    expect(s.cycles.filter((c) => c.kind === 'active')).toHaveLength(2);
    expect(s.cycles[1]!.status).toBe('completed');
  });

  it('keeps reactivated status during the recovery cycle', () => {
    const s = new Sim('2026-01-10');
    s.review('forgotten');
    s.review('remembered');
    expect(s.status).toBe('reactivated');
  });
});

describe('mastery and archive', () => {
  it('does not archive automatically when Day 30 passes', () => {
    const s = new Sim('2026-01-10');
    s.completeActive();
    expect(s.status).toBe('mastered');
    expect(s.pending).toBeNull();
    expect(s.cycles.some((c) => c.kind === 'archive')).toBe(false);
  });

  it('requires all four mastery criteria', () => {
    expect(checkMasteryEvidence({ ...GOOD_EVIDENCE, exampleSentence: '  ' }).missing).toEqual(['exampleSentence']);
    expect(checkMasteryEvidence({ meaningRecalled: false, structureUnderstood: false, exampleSentence: '', usageDemonstrated: false }).missing).toHaveLength(4);
    expect(() =>
      confirmMastery({
        entryStatus: 'mastered',
        completedActiveCycle: { kind: 'active', status: 'completed' },
        evidence: { ...GOOD_EVIDENCE, usageDemonstrated: false },
        confirmedAt: at('2026-02-10'),
        timezone: TZ,
        archiveCycleCount: 0,
      }),
    ).toThrow(LearningEngineError);
  });

  it('rejects archiving an entry that has not completed active learning', () => {
    const s = new Sim('2026-01-10');
    expect(() => s.confirm('2026-01-11')).toThrow(/Cannot archive/);
  });

  it('schedules archive reviews at 7 days, 1, 3 and 6 months from archive start', () => {
    const s = new Sim('2026-01-01');
    s.completeActive();
    s.confirm('2026-01-31');
    const dues: string[] = [];
    while (s.pending) {
      dues.push(s.pending.dueOn);
      s.review('remembered');
    }
    expect(dues).toEqual(['2026-02-07', '2026-02-28', '2026-04-30', '2026-07-31']);
    expect(s.status).toBe('archived');
    expect(s.cycles.at(-1)).toMatchObject({ kind: 'archive', status: 'completed', completedStages: 4 });
    expect(s.events).toContain('archive_retention_completed');
  });

  it('uses a 7-day reinforcement for difficult archive reviews without advancing', () => {
    const s = new Sim('2026-01-01');
    s.completeActive();
    s.confirm('2026-03-01');
    s.review('remembered'); // 03-08
    s.review('difficult'); // 1 month target 04-01
    expect(s.status).toBe('archived');
    expect(s.pending).toMatchObject({ stage: 2, kind: 'reinforcement', targetOn: '2026-04-01', dueOn: '2026-04-08' });
  });

  it('reactivates a forgotten archived item, preserving the old archive cycle', () => {
    const s = new Sim('2026-01-01');
    s.completeActive();
    s.confirm('2026-02-01');
    s.review('remembered');
    s.review('forgotten'); // 2026-03-01
    const archive = s.cycles.find((c) => c.kind === 'archive')!;
    expect(archive).toMatchObject({ status: 'closed_forgotten', completedStages: 1 });
    const recovery = s.cycles.at(-1)!;
    expect(recovery).toMatchObject({ kind: 'active', sequence: 2, isRecovery: true, reason: 'forgotten_archive', startedOn: '2026-03-01' });
    expect(s.status).toBe('reactivated');
    expect(s.events).toContain('archive_reactivated');
  });

  it('supports multiple archive cycles over an entry lifetime', () => {
    const s = new Sim('2026-01-01');
    s.completeActive();
    s.confirm('2026-02-01');
    s.review('forgotten');
    s.completeActive();
    s.confirm(addDays(s.attempts.at(-1)!.reviewedOn, 1));
    const archives = s.cycles.filter((c) => c.kind === 'archive');
    expect(archives.map((a) => [a.sequence, a.status])).toEqual([
      [1, 'closed_forgotten'],
      [2, 'in_progress'],
    ]);
    expect(s.cycles.filter((c) => c.kind === 'active')).toHaveLength(2);
    // Every attempt is preserved in order.
    expect(s.attempts.length).toBe(5 + 1 + 5);
  });
});

describe('validation', () => {
  it('rejects reviews that are not yet due', () => {
    const s = new Sim('2026-01-10');
    expect(() => s.review('remembered', '2026-01-10')).toThrow(/due on 2026-01-11/);
  });

  it('rejects reviews on a closed cycle (duplicate submission)', () => {
    const s = new Sim('2026-01-10');
    const cycle = { ...s.current };
    const pending = { ...s.pending! };
    s.review('forgotten');
    expect(() =>
      applyReview({ entryStatus: 'reactivated', cycle: { ...cycle, status: 'closed_forgotten' }, pending, outcome: 'remembered', reviewedAt: at('2026-01-12'), timezone: TZ, activeCycleCount: 2 }),
    ).toThrow(/Cycle is closed_forgotten/);
  });

  it('rejects a pending stage inconsistent with progress', () => {
    const s = new Sim('2026-01-10');
    expect(() =>
      applyReview({ entryStatus: 'new', cycle: s.current, pending: { ...s.pending!, stage: 3 }, outcome: 'remembered', reviewedAt: at('2026-01-20'), timezone: TZ, activeCycleCount: 1 }),
    ).toThrow(/inconsistent/);
  });

  it('rejects mismatched cycles', () => {
    const s = new Sim('2026-01-10');
    expect(() =>
      applyReview({ entryStatus: 'new', cycle: s.current, pending: { ...s.pending!, cycleId: 'other' }, outcome: 'remembered', reviewedAt: at('2026-01-11'), timezone: TZ, activeCycleCount: 1 }),
    ).toThrow(LearningEngineError);
  });

  it('throws for unknown stages', () => {
    expect(() => stageTargetDate('archive', '2026-01-01', 5)).toThrow(/Stage 5/);
  });

  it('does not mutate its inputs', () => {
    const s = new Sim('2026-01-10');
    const cycle = Object.freeze({ ...s.current });
    const pending = Object.freeze({ ...s.pending! });
    expect(() =>
      applyReview({ entryStatus: 'new', cycle, pending, outcome: 'forgotten', reviewedAt: at('2026-01-11'), timezone: TZ, activeCycleCount: 1 }),
    ).not.toThrow();
  });
});

describe('effectiveStatus', () => {
  it('derives Review Due from the pending due date', () => {
    expect(effectiveStatus('learning', { dueOn: '2026-01-11' }, '2026-01-11')).toBe('review_due');
    expect(effectiveStatus('learning', { dueOn: '2026-01-12' }, '2026-01-11')).toBe('learning');
    expect(effectiveStatus('archived', { dueOn: '2026-01-01' }, '2026-01-11')).toBe('archived');
  });
});
