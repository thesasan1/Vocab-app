# Project Status

_Last updated: 2026-11-29 (session 13)_

## Current state
Phase 0 is complete. Phase 1 foundation is mostly in place on the API side, and the core learning and archive engine (Phases 5.1 and 6.1) is implemented and tested as a standalone package. The learning persistence layer (5.2) is done and tested against real PostgreSQL. The backend API for auth and settings (Phase 2), the vocabulary notebook (Phase 3), reviews (5.3) and the archive (6.2, 6.3) is complete. The web app foundation (1.4) and auth screens are in place; notebook and review screens are next.

## Completed
- Monorepo (pnpm workspaces), strict TypeScript base config.
- `packages/learning-engine`: calendar/timezone utilities, central scheduling policy, active cycles (Day 1/3/7/14/30), Difficult reinforcement (+1 day active, +7 days archive), Forgotten → recovery cycle, mastery evidence + confirmation, archive cycles (7d/1m/3m/6m), archive reactivation, multiple cycles, derived Review Due status, daily queue with spec priority order.
- `packages/shared`: Zod schemas for the three categories, create-entry schema, tags, AI output validation, no-overwrite merge, hybrid field selection.
- `apps/api`: NestJS foundation (env validation, Prisma service, `/health/live`, `/health/ready`, error envelope, Helmet, CORS, Swagger at `/api/docs`).
- `LearningService` (apps/api/src/learning): transactional review submission, idempotency, concurrency guard, mastery confirmation, daily queue, entry history.
- DB integration test harness + CI job with PostgreSQL.
- Phase 2 backend: register/login/logout, rotating refresh tokens with theft detection, email verification, password reset, change password, sessions, profile, settings, account deletion, rate limiting (D-012 to D-015).
- Phase 3 API: entry CRUD (first learning cycle created atomically), race-safe duplicate prevention, tags, search, filters, sorting, cursor pagination, soft delete, entry history (D-016, D-017).
- Review and archive API: daily and overdue queues with cards, idempotent attempts, resumable sessions with progress and summary, review history, mastery confirmation, archive list, due and history (D-018).
- Prisma schema covering every logical entity in AGENTS.md §21; initial migration; DB triggers making `ReviewAttempt` and `EntryEvent` append-only.

## In progress
- Phase 1: web foundation (1.4), PWA (1.5) and structured logging (1.8) not started.
- Web: all core screens done. Practice, AI Assistant, Analytics and Notifications show upcoming states. Sections without screens show an honest upcoming state.
- PWA (1.5) not started.

## Pending
Phases 2–4 and 7–10 entirely; persistence/API/UI parts of Phases 5 and 6.

## Known bugs
None known.

## Blockers
- No AI provider key, VAPID keys, or email provider yet. Mock/console providers will be used in development (allowed only outside production).
- No deployment target chosen yet.

## Last completed task
AI-assisted Quick Add (Phase 4, D-024): provider abstraction (labelled mock + OpenAI-compatible adapter), versioned prompts, `POST /ai/suggest-entry` (preview only, hybrid, field-level validation, retry, timeout, DB-counted per-user limit, request and cost logging), and a bilingual "Suggest with AI" preview in Quick Add and edit that only fills what you select (PR #15).

## Exact next recommended task
1. **Blocked on the user for real AI:** a provider key (OpenAI or any OpenAI-compatible service) and a monthly budget; until then the mock runs in dev and production refuses to start with the mock.
2. **Phase 7 notifications:** daily review reminder at the user's chosen time (settings: daily study time, quiet hours, notifications on/off), Web Push with VAPID keys, BullMQ/Redis scheduler, in-app notification list; bilingual.
3. Then Phase 9 Practice (sentence writing with AI feedback, quizzes from the notebook).

## Latest test status (2026-11-29)
| Package | Result |
| --- | --- |
| learning-engine (Vitest) | 32 passed |
| shared (Vitest) | 16 passed |
| api unit (Jest) | 12 passed |
| api integration (Jest + PostgreSQL 16) | 56 passed (12 learning, 21 auth/account, 10 vocabulary, 6 reviews/archive, 7 AI) |
| web unit (Vitest) | 30 passed |
| web E2E (Playwright, desktop + mobile) | 40 passed |
| api typecheck, package typechecks | clean |
| prisma validate + migrate deploy on PostgreSQL 16 | passed |

## Risks
- **Timezone changes:** a user moving timezones mid-cycle; mitigated by storing the timezone per cycle (D-002). Timezone is now editable in settings; existing due dates keep their calendar dates.
- **Rate limiting is per instance** until Redis storage lands; configure `trust proxy` when deployed behind a load balancer.
- **Account deletion has no grace period** (D-014); confirm before launch.
- **Web Push on iOS:** only works for installed PWAs (iOS 16.4+); must be communicated in the UI.
- **AI cost and quality:** Persian explanations need a capable model; usage tracking and per-user rate limits are required before launch.
- **Notification scheduling at scale:** per-user timezone jobs; plan is a periodic BullMQ sweep keyed by local time plus dedupe keys rather than one job per user per day.

## Implementation notes
- Engine functions are pure: callers pass server `reviewedAt` and the user's timezone, and persist the returned transition atomically.
- "Review Due" is derived (D-006). Statuses persisted: NEW, LEARNING, DIFFICULT, MASTERED, ARCHIVED, REACTIVATED.
- Shared packages build to CommonJS (`dist/`); build them before running the API.
