# Project Status

_Last updated: 2026-11-29 (session 2)_

## Current state
Phase 0 is complete. Phase 1 foundation is mostly in place on the API side, and the core learning and archive engine (Phases 5.1 and 6.1) is implemented and tested as a standalone package. The learning persistence layer (5.2) is done and tested against real PostgreSQL. There is no auth or web frontend yet, so no user-facing endpoints are exposed.

## Completed
- Monorepo (pnpm workspaces), strict TypeScript base config.
- `packages/learning-engine`: calendar/timezone utilities, central scheduling policy, active cycles (Day 1/3/7/14/30), Difficult reinforcement (+1 day active, +7 days archive), Forgotten → recovery cycle, mastery evidence + confirmation, archive cycles (7d/1m/3m/6m), archive reactivation, multiple cycles, derived Review Due status, daily queue with spec priority order.
- `packages/shared`: Zod schemas for the three categories, create-entry schema, tags, AI output validation, no-overwrite merge, hybrid field selection.
- `apps/api`: NestJS foundation (env validation, Prisma service, `/health/live`, `/health/ready`, error envelope, Helmet, CORS, Swagger at `/api/docs`).
- `LearningService` (apps/api/src/learning): transactional review submission, idempotency, concurrency guard, mastery confirmation, daily queue, entry history.
- DB integration test harness + CI job with PostgreSQL.
- Prisma schema covering every logical entity in AGENTS.md §21; initial migration; DB triggers making `ReviewAttempt` and `EntryEvent` append-only.

## In progress
- Phase 1 (web foundation, PWA, CI not started).

## Pending
Phases 2–4 and 7–10 entirely; persistence/API/UI parts of Phases 5 and 6.

## Known bugs
None known.

## Blockers
- No AI provider key, VAPID keys, or email provider yet. Mock/console providers will be used in development (allowed only outside production).
- No deployment target chosen yet.

## Last completed task
5.2 LearningService with 12 PostgreSQL integration tests (PR #2, stacked on PR #1).

## Exact next recommended task
1. **Phase 2 auth**: register/login/logout, refresh-token rotation (Session), argon2 hashing, JWT access guard, `@CurrentUser()`, email verification + password reset (AuthToken, console email in dev), rate limiting, settings (timezone etc.), account deletion.
2. Then expose Phase 3 vocabulary CRUD (create entry calls `LearningService.startInitialCycle` in the same transaction) and Review/Archive endpoints (5.3, 6.2).
3. Then **1.4** web foundation.

## Latest test status (2026-11-29)
| Package | Result |
| --- | --- |
| learning-engine (Vitest) | 32 passed |
| shared (Vitest) | 8 passed |
| api unit (Jest) | 8 passed |
| api integration (Jest + PostgreSQL 16) | 12 passed |
| api typecheck, package typechecks | clean |
| prisma validate + migrate deploy on PostgreSQL 16 | passed |

## Risks
- **Timezone changes:** a user moving timezones mid-cycle; mitigated by storing the timezone per cycle (D-002). Needs product confirmation of behaviour in Phase 2 settings.
- **Web Push on iOS:** only works for installed PWAs (iOS 16.4+); must be communicated in the UI.
- **AI cost and quality:** Persian explanations need a capable model; usage tracking and per-user rate limits are required before launch.
- **Notification scheduling at scale:** per-user timezone jobs; plan is a periodic BullMQ sweep keyed by local time plus dedupe keys rather than one job per user per day.

## Implementation notes
- Engine functions are pure: callers pass server `reviewedAt` and the user's timezone, and persist the returned transition atomically.
- "Review Due" is derived (D-006). Statuses persisted: NEW, LEARNING, DIFFICULT, MASTERED, ARCHIVED, REACTIVATED.
- Shared packages build to CommonJS (`dist/`); build them before running the API.
