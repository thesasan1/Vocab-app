# Project Status

_Last updated: 2026-12-02_

## Current state
All v1.0 phases (0–10) are implemented: auth, the bilingual notebook, reviews and the archive, practice, AI help (OpenRouter), notifications and Web Push, analytics, the PWA, deployment, backups, monitoring, accessibility and keyboard gates, a performance budget, and privacy/terms pages. What's left for v1.0 is owner work: reviewing the legal text, the production settings in docs/RELEASE_CHECKLIST.md §A, and approving the `v1.0.0` tag.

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
- Visual polish passes across the app (D-044).

## Pending (not blocking v1.0)
- NestJS 12 (ES modules only) after v1.0.
- Real-device checks: iPhone Add to Home Screen push, the new icon, a screen-reader pass (RELEASE_CHECKLIST §C).

## Known bugs
None known.

## Blockers
- Production settings need the owner: server and domain with HTTPS, SMTP with SPF/DKIM, `OPENROUTER_API_KEY`, VAPID keys, the alert webhook, and an off-site backup destination (RELEASE_CHECKLIST §A).

## Last completed task
Collections (D-049): nested collections, multi-collection membership, contexts per word. Scoped review and practice (D-050): one collection, a category, or overdue/difficult/archive focus, on the same schedule. Learning Inbox (D-051): paste text, AI extraction through a Postgres job queue, approve/edit/reject; automation levels, regenerate and Quick Add drafts (D-052). Field provenance and edit history (D-053). Layered duplicate detection (D-054), merging (D-055), AI collection suggestions (D-056). File storage and text file import (D-057: TXT, Markdown, SRT, VTT, CSV; long files read in parts with stop and resume). PDF, DOCX and XLSX import in an isolated worker (D-058). Learning assistant on every page with a validated tool layer, confirmations and an audit trail (D-059). Expansion plan in DEVELOPMENT_PROGRESS.md.

## Exact next recommended task
- **Expansion (docs/EXPANSION_SPEC.md):** D-059 (learning assistant) is in a draft PR awaiting the owner's merge. Next: more assistant tools (quiz from a collection, weakness analysis), then URL capture with SSRF protection and the Web Share Target (no owner keys needed), then image OCR and voice (need owner keys for vision/STT).
0. **Payments (D-048):** `Payment` records and the Zarinpal checkout (request → redirect → verify, idempotent, sandbox-tested), then the international gateway once the owner picks one.
1. **Owner review of the privacy and terms text.** Then set `LEGAL_CONTACT` and `LEGAL_DRAFT = false` in `apps/web/src/lib/legal.ts`.
2. **Tag `v1.0.0`** after the owner works through docs/RELEASE_CHECKLIST.md sections A–D (owner approves the tag).
3. **Google Play app** as a Trusted Web Activity (waits for the owner's production domain).
4. **More UI polish passes** (settings, sign-in pages, dark mode and Persian checks; no owner input needed).
5. **Waiting on user:** server/domain, SMTP, `OPENROUTER_API_KEY` in `.env`, VAPID keys, alert webhook, account-deletion policy, off-site backups (all listed in RELEASE_CHECKLIST §A).

## Latest test status (2026-12-03)
| Package | Result |
| --- | --- |
| learning-engine (Vitest) | 32 passed |
| shared (Vitest) | 46 passed |
| api unit (Jest) | 41 passed |
| api integration (Jest + PostgreSQL 16 + Redis 7) | 126 (123 locally: 3 need Redis; 4 file import; 12 capture/inbox/automation; 4 collection suggestions; 2 provenance; 4 duplicates and merge; 7 collections; 4 scoped review/practice; 5 billing; 7 notification types/preferences/email; 12 learning, 22 auth/account, 10 vocabulary, 6 reviews/archive, 8 AI, 8 notifications/push, 3 analytics, 3 practice, 1 request ids, 4 rate-limit storage) |
| web unit (Vitest) | 39 passed |
| web E2E (Playwright, desktop + mobile) | 115 passed, 3 skipped (phone-only tests on desktop, desktop-only budget on mobile) |
| api typecheck, package typechecks | clean |
| prisma validate + migrate deploy on PostgreSQL 16 | passed |

## Risks
- **Timezone changes:** a user moving timezones mid-cycle; mitigated by storing the timezone per cycle (D-002). Timezone is now editable in settings; existing due dates keep their calendar dates.
- **Rate limiting** is shared through Redis (D-036); set `TRUST_PROXY_HOPS` when deployed behind a load balancer.
- **Account deletion has no grace period** (D-014); confirm before launch.
- **Web Push on iOS:** only works for installed PWAs (iOS 16.4+); must be communicated in the UI.
- **AI cost and quality:** Persian explanations need a capable model; usage tracking and per-user rate limits are required before launch.
- **Notification scheduling at scale:** per-user timezone jobs; plan is a periodic BullMQ sweep keyed by local time plus dedupe keys rather than one job per user per day.

## Implementation notes
- Engine functions are pure: callers pass server `reviewedAt` and the user's timezone, and persist the returned transition atomically.
- "Review Due" is derived (D-006). Statuses persisted: NEW, LEARNING, DIFFICULT, MASTERED, ARCHIVED, REACTIVATED.
- Shared packages build to CommonJS (`dist/`); build them before running the API.
