# Learning Engine

`packages/learning-engine` is the source of truth for scheduling. It is pure: no I/O, no clock, no ORM.

## Concepts
- **Cycle** — an active learning period (`kind: active`) or archive retention period (`kind: archive`). Numbered per kind (`sequence`). Status: `in_progress`, `completed`, `closed_forgotten`. Never deleted.
- **Pending review** — the single next review of an entry: `stage`, `kind` (`stage` | `reinforcement`), `targetOn` (original stage date, kept through reinforcements), `dueOn`.
- **Transition** — the result of `applyReview`: attempt record, cycle update, optional new cycle, next pending review, new entry status, and events for the timeline.

## Schedules (default policy, `policy.ts`)
| Active stage | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Offset from cycle start | 1 day | 3 days | 7 days | 14 days | 30 days |

| Archive stage | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| Offset from archive start | 7 days | 1 month | 3 months | 6 months |

Next due = `max(stage target, reviewedOn + 1)`. Months clamp to month end.

## Outcomes
| Outcome | Active cycle | Archive cycle |
| --- | --- | --- |
| Remembered | stage completed → next stage; after stage 5 the cycle completes and the entry becomes `mastered` (eligible, not archived) | next stage; after stage 4 the cycle is `completed` (retention completed), entry stays `archived`, no more reviews |
| Difficult | reinforcement of the same stage in 1 day; status `difficult` | reinforcement in 7 days; status stays `archived` |
| Forgotten | cycle `closed_forgotten`; new recovery active cycle starting today; status `reactivated` | archive cycle `closed_forgotten` + `archive_reactivated`; new recovery active cycle; status `reactivated` |

## Mastery
`confirmMastery` requires status `mastered`, a completed active cycle and all four criteria (`checkMasteryEvidence`). It creates a new archive cycle starting on the confirmation date.

## Queue
`buildDailyQueue` returns due items once per entry, ordered: recovery → overdue active → today active → overdue archive → today archive, then oldest due date, then entry id.

## Persistence contract
The API must apply a transition in a single transaction, guard with `VocabularyEntry.version`, require an idempotency key, and append the attempt and events (never update them).
