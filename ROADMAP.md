# Roadmap

Statuses: Not Started · In Progress · Blocked · Completed

## Phase 0 — Repository assessment and architecture — **Completed**
| Task | Status | Notes |
| --- | --- | --- |
| Inspect repository (only AGENTS.md + empty README at start) | Completed | 2026-11-29 |
| Architecture, folder structure, database plan | Completed | docs/ARCHITECTURE.md, docs/DATABASE.md |
| Risks and milestones | Completed | PROJECT_STATUS.md |
| Decisions recorded | Completed | DECISIONS.md |

## Phase 1 — Project foundation — **In Progress**
| Task | Status | Depends on | Done when |
| --- | --- | --- | --- |
| 1.1 Monorepo, TS config, workspace scripts | Completed | — | `pnpm test` / `pnpm typecheck` run all packages |
| 1.2 API foundation (Nest, config validation, Prisma service, health, error envelope, Helmet, Swagger) | Completed | 1.1 | API tests pass |
| 1.3 Prisma schema + initial migration + append-only triggers | Completed | — | Migrations apply on PostgreSQL 16 |
| 1.4 Web foundation (Next.js, Tailwind, shadcn/ui, design tokens, light/dark, RTL/LTR, app shell + navigation) | Completed | 1.1 | Builds; responsive shell with all 8 sections |
| 1.5 PWA foundation (manifest, service worker, offline fallback) | Completed | 1.4 | Installable, offline page served |
| 1.6 CI workflow (GitHub Actions: install, typecheck, test, Postgres service) | Completed | 1.2 | Green on PRs |
| 1.7 DB integration test harness (real Postgres per test run) | Completed | 1.3 | Integration tests run locally and in CI |
| 1.8 Structured logging + request IDs | Not Started | 1.2 | |
| 1.9 Interface languages: English and Persian (RTL) | Completed | 1.4 | Every screen in both languages; direction, digits and dates follow the locale |

## Phase 2 — Authentication and settings — Completed (OAuth optional, later)
| Task | Status |
| --- | --- |
| 2.1 Register / login / logout, argon2id hashing | Completed |
| 2.2 Access JWT + rotating refresh tokens with reuse detection, cookie (web) and body (native) transport | Completed |
| 2.3 Global auth guard, `@Public()`, `@CurrentUser()`, session check per request | Completed |
| 2.4 Email verification + resend, forgot/reset password, console + SMTP email | Completed |
| 2.5 Profile, settings (timezone, languages, theme, goal, study time, quiet hours, default category) | Completed |
| 2.6 Session list/revoke, change password, account deletion | Completed |
| 2.7 Rate limiting (global + auth) | Completed (in-memory; Redis store in Phase 8) |
| 2.8 Web UI: sign-up, login, verify, reset, settings screens | Completed |
| 2.9 OAuth providers | Not Started (architecture ready: sessions are provider-agnostic) |

## Phase 3 — Vocabulary notebook — **Completed**
| Task | Status |
| --- | --- |
| 3.1 Category seeding + `GET /categories` with field lists | Completed |
| 3.2 Entry CRUD with category-validated data; creation starts the first learning cycle in the same transaction | Completed |
| 3.3 Duplicate prevention (per user + category, race-safe) | Completed |
| 3.4 Tags (`GET /tags` with counts) | Completed |
| 3.5 Search (term, data, tags), filters (category, status, tag, collection), sorting, cursor pagination | Completed |
| 3.6 Entry details + full history (`GET /vocabulary/:id/history`) | Completed |
| 3.7 Web: notebook list, details page, Quick Add | Completed |

## Phase 4 — AI assistant — In Progress (assisted Quick Add done; real provider needs a key)
Provider abstraction (mock + OpenAI adapter), prompt templates with versions (AIPromptVersion), structured JSON output, field-level validation (`validateAiSuggestions`), hybrid mode with no-overwrite merge (`mergeSuggestions`), regenerate all/selected, usage + cost tracking, timeouts, retry limits, per-user rate limit.

## Phase 5 — Active learning engine (persistence + UI) — In Progress
| Task | Status |
| --- | --- |
| 5.1 Pure engine: cycles, stages, outcomes, recovery, queue | Completed (packages/learning-engine) |
| 5.2 LearningService: apply transitions transactionally (cycle, schedule, attempt, events, status, version check, idempotency) | Completed |
| 5.3 Review API: today/overdue queue, sessions (pause/resume), attempt submission | Completed |
| 5.4 Review UI: prompt → reveal → outcome, progress, completion summary | Completed |
| 5.5 Entry history timeline API + UI | Completed |
| 5.6 Review history API (`GET /reviews/history`) | Completed |

## Phase 6 — Archive and retention — In Progress
| Task | Status |
| --- | --- |
| 6.1 Engine: mastery evidence, archive cycles, archive outcomes, reactivation, multiple cycles | Completed |
| 6.2 Mastery confirmation API + UI | Completed |
| 6.3 Archive list, archive due, archive history | Completed (Archive tab in the notebook; archive checks run in Daily Review) |

## Phase 7 — Notification system — **Completed** (in-app, Web Push and email; all types completed in D-043)
Preferences, in-app center, BullMQ scheduler (timezone-aware, quiet hours, dedupe keys), daily/overdue/archive/recovery/streak/milestone notifications, Web Push (VAPID, subscription lifecycle), email provider abstraction, delivery logs, deep links.

## Phase 8 — Dashboard and analytics — **Completed** (summary + activity API, Analytics page, dashboard streak)
## Phase 9 — Practice module — **Completed** (quizzes + AI sentence feedback)
## Phase 10 — Production readiness — In Progress (containers, deploy guide, request ids, JSON logs, CSP, security checklist, automated backups, alerts and uptime, Redis rate-limit storage, v1.0 checklist and QA pass done; privacy/terms pages and the v1.0.0 tag remain, both waiting on the owner)
