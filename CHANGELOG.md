# Changelog

All notable changes to this project are documented here.

## [Unreleased]

### Changed — 2026-12-04 (Assistant experience)
- Assistant replies now show formatting (bold, lists, headings, code) instead of raw `**` marks.
- Sending a message no longer locks the input: your message appears at once, the box clears, and a typing indicator shows while the reply comes. The input grows with your text.
- The assistant panel grows with the conversation up to the screen height and then scrolls the conversation only; it no longer has a second scroll that jumped to empty space. The assistant page scrolls with the page as before.
- Ask the assistant to switch the theme or language, or to open a page ("take me to add a new word"), and it does it right away, with Undo (D-061).
- `AI_PROVIDER=OpenRouter` (any letter case) is accepted in `.env`.

### Fixed — 2026-12-04 (AI setup)
- `apps/api/.env` is now read when the API starts with `pnpm start`; before, keys put there were ignored and the mock AI answered. Values set in the environment (Docker, CI) still win.
- AI failures now record the provider's own reason (wrong key, unknown model, no free endpoint, rate limit) in the log and the AI request history. The startup log says which AI and model are in use.
- New `pnpm --filter @vocab/api ai:check` sends one test request and explains what to fix.
- `.env.production.example` now has the OpenRouter settings (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`); `AI_MODEL` only applies to `AI_PROVIDER=openai`.
- Only two settings are needed for real AI: `OPENROUTER_API_KEY` and the model name. When the key is set and `AI_PROVIDER` is unset or still `mock`, OpenRouter is used; the model may be given as `OPENROUTER_MODEL` or `AI_MODEL`.

### Added — 2026-12-03 (Assistant tools)
- The assistant can analyse your recent reviews (recall by category, items you keep missing, recent mistakes) and give advice, and build a short quiz from your notebook or a collection that you answer right in the chat. Quizzes don't change your review schedule (D-060).
- It can also move entries between collections, take them out of a collection, and change an entry's meaning, example or context. The confirmation card shows the old and new value, and the change is kept in the entry's history.

### Added — 2026-12-03 (Learning assistant)
- An AI learning assistant on every page and at `/assistant`: it explains words and grammar and works with your own notebook — finds entries (also ones you haven't reviewed for a while), shows your progress and hardest items, lists collections, and starts a review or practice. It can add an entry, file entries in a collection or create a collection, but only after you confirm. It knows which entry or collection you're looking at. Every action is recorded (D-059).

### Added — 2026-12-03 (Document import)
- Import PDF, Word (DOCX) and Excel (XLSX) files up to 10 MB into the Learning Inbox. Documents are read in an isolated worker with memory and time limits; password-protected files and scans without text get a clear message (D-058).
- Files can now hold up to 200,000 characters of text, read in up to ten parts.

### Added — 2026-12-03 (File import)
- Import a TXT, Markdown, SRT, WebVTT or CSV file (up to 1 MB) in the Learning Inbox. Subtitle timings and tags are removed, and the file name becomes the source, so collection suggestions work too (D-057).
- Long files are read in parts with progress; you can stop and continue later, and parts already read are not sent to the AI again.
- Uploaded files are kept with your account and deleted with it. New settings: `STORAGE_DRIVER`, `STORAGE_DIR` (Docker: the `uploads` volume).

### Added — 2026-12-03 (Collection suggestions)
- After a capture, the Learning Inbox suggests collections for it: the matching show, season or episode you already have, or a new one to create from the source title (for example "Friends S01E04" → Episode 4 under Season 1) (D-056).
- Nothing is filed or created until you choose; at the smart and highly automated levels, confident existing collections are pre-selected.
- Inbox items show the collections they will be saved to.

### Added — 2026-12-03 (Merge and add as context)
- When a term is already saved in another form, "Add my example there" saves your example on the existing entry instead (D-055).
- The entry page lists possible duplicates and can merge one into it: contexts, collections and tags move over, only empty fields are filled, review history is kept.
- Learning Inbox "Add to existing" also works for other forms of a saved term.

### Added — 2026-12-03 (Duplicate detection)
- While you type a term, the form shows saved entries that are the same, another form of it ("broke the ice"), or similar, and can ask the AI whether a similar one is the same item (D-054). Saving is never blocked by the hint.
- The Learning Inbox also flags other forms of terms you already saved.

### Added — 2026-12-03 (Field provenance)
- Each field remembers whether it came from AI, AI then edited by you, or you (D-053); the entry page marks AI fields.
- Edit history: the timeline says which fields changed and can show the old and new values.

### Added — 2026-12-03 (Inbox automation)
- Settings → AI automation: AI assisted (default), Smart, or Highly automated, with a required confidence (D-052).
- Smart groups confident items for one-tap approval; Highly automated saves them for you, and anything uncertain waits in the inbox.
- Regenerate AI details for an inbox item (your own edits are kept).
- Quick Add: "Save to inbox for later" with just the term.
- Inbox tabs: Waiting, Saved, Rejected.

### Added — 2026-12-03 (Learning Inbox)
- Fixed a race in the collections E2E test (empty-state button).
- Learning Inbox: paste subtitles, an article or notes; AI finds expressions, phrasal verbs and mistakes with the sentence they came from (D-051).
- Approve, edit or reject each item, or approve all; nothing reaches your notebook without your approval.
- Items already in your notebook are marked, and can be added there as another context.
- Uncertain items are flagged "Check this". The same text twice is recognised.
- With AI off, each line becomes an item for you to complete.

### Added — 2026-12-02 (review a collection)
- Review or practise just one collection, with or without its sub-collections; each collection shows how many of its words are due (D-050).
- Review filters: all due, overdue, difficult, or archive checks.
- A word reviewed from a collection counts everywhere: there is still one schedule per word.

### Added — 2026-12-02 (collections)
- Collections: your own nested folders (Friends › Season 1 › Episode 2) with icons, descriptions, reorder, move, archive and safe delete that keeps every word (D-049).
- One word can sit in several collections; add many at once from the notebook, or save a new word straight into a collection.
- Contexts on each word: the sentence, source, season, episode, page, time and link where you met it.
- Expansion brief and plan: docs/EXPANSION_SPEC.md and DEVELOPMENT_PROGRESS.md.

### Added — 2026-12-02 (plans and free trial)
- Free and Pro plans with a 14-day Pro trial for every account, no card needed (D-048).
- Pricing page in toman or US dollars, picked from the visitor's country with a manual switch.
- Plan section in settings with trial days left and usage.
- Free-plan limits on notebook size and daily AI suggestions, with a link to the plans.

### Changed — 2026-12-02 (glass design)
- New glass look across the app: soft backdrop with frosted cards, bars, sheet and dialogs, in light and dark (D-047).
- The phone Quick Add button floats in a notch with an even gap around it.
- Solid surfaces for people who turn on "reduce transparency".

### Changed — 2026-12-02 (settings polish)
- Settings has a sticky row of section links that highlights where you are (D-046).
- Reminder and notification on/off options are switches.

### Security — 2026-12-02 (zod 4)
- Validation runs on zod 4.6 (D-045). The dependency audit now passes with no accepted advisories.
- Error messages for invalid fields read the same in both languages as before.

### Changed — 2026-12-02 (visual polish, second pass)
- Notebook rows start with a colored letter tile per category (expressions, phrasal verbs, common mistakes), and "due" or "overdue" shows as a small pill.
- Daily Review: the Forgotten, Difficult and Remembered buttons have icons, and Android phones give a short vibration when you answer. The "session complete" check pops in.
- The phone top bar is flat at the top of a page and shows its edge and shadow once you scroll.

### Fixed — 2026-12-02
- The Review tab badge now updates as you answer, instead of keeping the old count until you change page.

### Changed — 2026-12-02 (phone navigation and visual polish)
- New bottom bar on phones (D-044): Home, Notebook, a raised Quick Add button sitting in a notch in the middle, Daily Review with a badge for items due today, and More. The active tab gets a soft pill behind its icon.
- Notifications moved to a bell in the phone top bar, with an unread count. Practice moved into More, which now opens as a grid of tiles.
- The dashboard's review card is now a colored hero with a large count and one clear "Start review" button.
- Practice modes each have their own icon and color. Cards are a little rounder and primary buttons have a soft colored shadow.

### Added — 2026-11-30 (all notification types)
- New notifications (D-043): recovery and archive review, "still overdue" (at most every other day), streak reminder in the evening, milestones (100/500 entries, first completed cycle, first archived item, 7/30/100-day streaks), and an optional "nothing due" nudge.
- Settings → Notifications: choose in app, push and email for each type. Settings → Reminders: choose the weekdays reminders go out.
- Email notifications to a confirmed address, in the user's language, with a link to turn them off.
- Unread overdue, recovery, archive and streak reminders clear themselves once they no longer apply.

### Changed — 2026-11-30 (NestJS 11)
- The API runs on NestJS 11 and Express 5 (D-042). No change in behavior.
- Removed the dependency overrides and three of the four accepted security advisories. Only the zod advisory remains, until the zod 4 migration.

### Added — 2026-11-30 (privacy and terms)
- `/privacy` and `/terms` pages in English and Persian (D-041), readable signed in or out, with the "last updated" date in each language's calendar.
- Sign-up shows "By creating an account, you agree to the Terms of use and the Privacy policy", with links. Settings has an About section with both links.
- The text is a draft for the owner to review, and the pages say so until `LEGAL_DRAFT` is set to false in `apps/web/src/lib/legal.ts`. The contact address goes in `LEGAL_CONTACT` in the same file.

### Removed
- The outdated "push notifications arrive with the notifications update" line in Settings.

### Security and quality — 2026-11-30 (hardening)
- Dependency audit in CI: `pnpm audit --prod --audit-level=moderate` fails the build on any new advisory. Reviewed exceptions are listed in `package.json` with their reasons in D-040.
- Patched transitive dependencies pinned by NestJS 10 (multer, body-parser, qs, lodash, js-yaml) through pnpm overrides. This clears 13 high and 8 moderate advisories.
- The AI suggestion request now caps its `fields` list.
- Keyboard E2E: logical tab order and keyboard-only sign-up, a visible focus ring on every focus stop, the skip link, the delete dialog (Escape returns focus), and the mobile "More" sheet.
- The mobile "More" sheet now keeps Tab inside it and gives focus back to the More button when closed with Escape.
- Performance budget E2E: compressed JS ≤ 300 KB, CSS ≤ 40 KB, total ≤ 600 KB and LCP ≤ 2.5 s (4 s on CI) on the main screens, uncached. Today's figures are about 185–200 KB of JS and under 1 s LCP locally.

### Added — 2026-11-30 (OpenRouter)
- `AI_PROVIDER=openrouter` (D-039): real AI through OpenRouter, using free models by default (`OPENROUTER_MODEL=openrouter/free`). Paste `OPENROUTER_API_KEY` into `.env` to switch it on.
- AI responses wrapped in a ```json fence or surrounded by text are unwrapped before validation, as free models sometimes do.
- Free-model requests are logged with a cost of 0.

### Added — 2026-11-30 (accessibility)
- Automated WCAG 2.1 A/AA audit (axe-core) of every main screen in English, Persian and dark mode, run in CI.

### Fixed
- Contrast: warning text ("Not confirmed yet", "Difficult") and the dark-theme red button now meet 4.5:1. Analytics tiles with zero items are no longer faded below the contrast minimum.
- The logo link's accessible name now matches its visible text.
- A flaky E2E test (notebook filters on mobile) now waits for the filters to render.

### Added — 2026-11-30 (app icon)
- New app icon and brand mark: a flashcard showing "Aa" on an indigo tile, with a gold spark for the AI assistant.
- Exported for every surface: browser tab (SVG, 16, 32, favicon.ico), iPhone home screen (180, full bleed), Android and install (192/512 "any", 192/512 maskable within the safe zone), and a white silhouette badge for Android push notifications.
- The in-app logo now uses the same mark.
- `apps/web/scripts/render-icons.mjs` regenerates every PNG from the SVG sources with headless Chromium.

### Added — 2026-11-30 (v1.0 preparation)
- `docs/RELEASE_CHECKLIST.md`: owner decisions, deploy, real-device smoke test in both languages, security sign-off, release steps.
- README rewritten with a 5-minute local quick start and the current stack.

### Fixed
- Notebook filters on phones: "All categories" and "Newest first" were cut off. They now sit two per row. A new E2E test guards this.

### Changed — 2026-11-30 (shared rate limits)
- Rate limits are counted in Redis when `REDIS_URL` is set, so they hold across several API servers. If Redis is unreachable, limits fall back to each server's memory and an alert is sent.

### Added — 2026-11-30 (alerts and uptime)
- Optional Slack/Discord webhook alerts (`ALERT_WEBHOOK_URL`) for server errors, failed reminder runs and failed backups, throttled and free of learner data.
- `/readyz` on the web app for uptime monitors (checks web, API and database together).

### Added — 2026-11-30 (backups)
- Nightly verified database backups in the production stack (`backup` service), with 14-day retention, plus a restore script with a safe scratch-database drill. CI tests backup, restore and retention.

### Added — 2026-11-30 (email verification)
- Verification and password-reset emails in English or Persian (matching your language), with a styled HTML version and a button.
- Signing up keeps the language you picked on the sign-up page.
- Resending the verification email is limited to once a minute, with a friendly message.

### Fixed
- Opening a verification link a second time now says "Email confirmed" instead of "invalid link".

### Added — 2026-11-30 (notifications on the dashboard)
- Dashboard: "To review today" (the words waiting, answers hidden), a Notifications card (latest three, tap to open), your reminder time with a Change link, and a one-tap push opt-in, in English and Persian.

### Changed
- Daily review reminders are on by default at 20:00 local time for every account.
- Today's reminder is marked read automatically once all of today's reviews are done.

### Added — 2026-11-30 (Phase 10: hardening)
- Request ids: `X-Request-Id` on every API response, in every log line, and in error bodies (`error.requestId`).
- JSON structured logs in production (`LOG_FORMAT`), with one access line per request (no query strings).
- Content-Security-Policy on the web app, plus an E2E check for violations.
- docs/SECURITY.md: controls in place, a go-live checklist and known limitations.

### Changed — 2026-11-30
- When AI is turned off on the server (`AI_PROVIDER=none`), the AI buttons and the Write-a-sentence practice mode are hidden; `GET /ai/status` now includes `enabled`.

### Added — 2026-11-30 (Phase 10: deploy)
- Dockerfiles for the API and web app, `docker-compose.prod.yml`, `.env.production.example`, and docs/DEPLOYMENT.md (secrets, HTTPS proxy, backups, updates).
- CI `docker` job: builds both images and smoke-tests the production stack (health, login page, sign-up through the proxy).
- `AI_PROVIDER=none` to run without an AI provider; web `/healthz`.

### Fixed
- Sign-up no longer fails when the verification email can't be sent.

### Added — 2026-11-30 (Phase 9: write a sentence)
- Practice › Write a sentence: use a word from your notebook in your own sentence and get AI feedback (correct / almost / not quite, a suggested version, and an explanation in your explanation language), in English and Persian. Mock AI in development.
- API: `POST /practice/sentence`; practice modes now include `sentence`.

### Added — 2026-11-30 (Phase 9: practice quizzes)
- Practice page in English and Persian with three quiz modes built from your notebook: pick the meaning, complete the sentence, spot the correct version. Locked modes say how many more entries they need.
- API: `GET /practice/modes`, `GET /practice/quiz`, `POST /practice/answer` (checked server-side). New `PracticeAttempt` table; practice never changes your review schedule.

### Added — 2026-11-29 (Phase 8: analytics)
- API: `GET /analytics/summary` (streak, entry counts by status and category, 30-day outcomes and recall rate, recall by category, hardest items, due today) and `GET /analytics/activity?days=` (reviews per day by outcome).
- Analytics page in English and Persian: streak, 30-day reviews and recall, an accessible daily activity chart, recall by category, status breakdown and hardest items; empty state for new learners.
- Dashboard streak card linking to Analytics.

### Added — 2026-11-29 (Phase 7: Web Push)
- Push notifications for the daily reminder (VAPID): `GET /push/config`, `POST/DELETE /push/subscriptions`, `POST /push/test`; expired subscriptions are revoked automatically and every push is logged.
- Service worker shows pushes and opens the app at the right page on tap.
- Settings › Reminders: per-device "Push on this device" with Turn on, Send a test and Turn off, in English and Persian, with clear messages for unsupported browsers, blocked permission and servers without push.

### Fixed
- Reminder scheduler: removed a session-level advisory lock that, with the connection pool, could stay held and silently stop reminders; duplicates are still prevented by the per-day unique key.

### Added — 2026-11-29 (Phase 7: daily reminders, in-app)
- Reminder scheduler (once a minute; time zone and quiet hours aware; one reminder per local day; only when items are due; text in the user's language; safe across instances).
- Notifications API: list, unread count, mark read, mark all read, dismiss.
- Notifications page (English and Persian) with unread markers, open-to-review, dismiss and mark all read; unread badges in the sidebar and the mobile More button.

### Added — 2026-11-29 (Phase 4 AI-assisted Quick Add)
- API: AI provider abstraction (labelled mock + OpenAI-compatible adapter), versioned prompts, `GET /ai/status`, `POST /ai/suggest-entry` (preview only; hybrid; field-level validation; timeout and one retry; per-user hourly limit; request, token and cost logging).
- Web: "Suggest with AI" in Quick Add and edit, in English and Persian. A preview lets you pick fields; existing text is never replaced without an explicit tick; AI-filled fields stay highlighted until edited.

### Added — 2026-11-29 (Phase 2.8 settings)
- Settings in English and Persian: profile name; learning preferences (daily goal, default Quick Add category, explanation language, time zone); appearance and language; install app; change password (signs out other devices); signed-in devices with per-device and all-others sign-out; permanent account deletion that needs your password and typing DELETE.

### Added — 2026-11-29 (Phase 1.5 PWA foundation)
- Installable app: manifest, icons (incl. maskable and Apple touch), shortcuts to Daily Review and Quick Add.
- Service worker with an offline page in the user's language; build assets cached, API data never cached.
- Install option in Settings (prompt, iOS instructions, installed state).

### Added — 2026-11-29 (English and Persian interface)
- Full Persian (فارسی) translation of every screen, with right-to-left layout, Vazirmatn typography, Persian digits and Solar Hijri dates.
- Language switcher on sign-in pages, in the sidebar, the mobile More menu and Settings; remembered per device and saved to the account (`interfaceLanguage`), so a new device follows the account.
- English vocabulary stays left-to-right inside the Persian interface; Persian meanings stay right-to-left inside the English one.
- Translated validation messages; dictionary parity test; Persian E2E journey.

### Fixed
- Auth: a refresh whose response was lost (page navigation aborting it, a flaky connection) no longer signs the user out or revokes the session; within the 15-second grace window the old token is honoured once more (D-023).

### Added — 2026-11-29 (Phase 6.2 mastery confirmation UI)
- Entry page: mastery check for entries that completed their active cycle (three criteria plus a new sentence of your own), then the entry moves to the Archive with its first archive check scheduled.
- "Ready for a mastery check" lists on the dashboard and after a review session.
- E2E: five remembered stages → mastery check (validation, then success) → Archive.

### Fixed
- API: `masteryEligible` stayed true after an entry was archived; it now reflects the current status (eligible only while `mastered`).

### Added — 2026-11-29 (Phase 5.4 Daily Review screen)
- `/review`: today's queue at a glance (total, active, archive, overdue, recovery, time estimate), then one card at a time.
- Answer hidden until revealed; Forgotten / Difficult / Remembered with keyboard shortcuts (Space, 1, 2, 3); focus moves to each new card.
- Retry-safe answers (one idempotency key per answer), progress bar, pause and resume, completion summary, caught-up state.
- E2E: full session including keyboard use, pause, resume and summary; `makeDue` test helper (D-020).

### Added — 2026-11-29 (Phase 3.7 notebook screens)
- Notebook list: debounced search, category/status/sort filters, tag chips, All/Active/Archive tabs, infinite scroll with a Load more fallback, filters kept in the URL; loading, error, empty and no-match states.
- Entry page: all filled fields (Persian right-to-left), tags, next review, learning timeline, edit and delete with confirmation; not-found state.
- Quick Add and edit for all three categories, driven by the shared schemas: essentials first, the rest under More details; tags; Save and add another; duplicate warning linking to the existing entry; default category from settings or the last one used.
- 9 more web unit tests (field config matches the shared schemas), 2 more E2E scenarios.

### Added — 2026-11-29 (Phase 1.4 web foundation, Phase 2.8 auth screens)
- `apps/web`: Next.js 16 app with design tokens, light/dark/system themes, Inter + Vazirmatn, reduced-motion support.
- Responsive app shell: desktop sidebar; mobile bottom bar with Daily Review in the centre, a More sheet and an always-visible Add button; skip link.
- All eight sections routed. Dashboard shows today's review count (with loading, error and caught-up states) and an email-confirmation banner with resend. Settings has theme and sign-out. Other sections show what they will do until their phase lands.
- Sign-up, sign-in, forgot password, reset password and verify email screens, validated with the shared schemas.
- Typed API client with single-flight token refresh; same-origin `/api/v1` proxy.
- 8 Vitest unit tests, 7 Playwright E2E scenarios on desktop and mobile (14 runs), added to CI.
- API: `TRUST_PROXY_HOPS` setting.

### Added — 2026-11-29 (Phases 5.3, 5.6, 6.2, 6.3 review and archive API)
- `GET /reviews/today`, `GET /reviews/overdue`: the daily queue in spec priority order, with card content.
- `POST /reviews/:entryId/attempt` with a required `Idempotency-Key` header.
- `POST /reviews/sessions` (start or resume), `GET /reviews/sessions/:id` (progress, remaining cards, summary), `POST /reviews/sessions/:id/pause`.
- `GET /reviews/history` with outcome and entry filters and a cursor.
- `GET /archive`, `GET /archive/due`, `POST /archive/:id/confirm-mastery`, `GET /archive/:id/history`.
- 6 HTTP integration tests and 2 shared tests.

### Changed
- LearningService errors carry codes (`ENTRY_NOT_FOUND`, `SESSION_NOT_FOUND`, `SESSION_COMPLETED`); answering inside a completed session is rejected.

### Added — 2026-11-29 (Phase 3 vocabulary notebook API)
- `GET /categories`, `GET /tags`, `GET/POST /vocabulary`, `GET/PATCH/DELETE /vocabulary/:id`, `GET /vocabulary/:id/history`.
- Creating an entry starts its first learning cycle in the same transaction.
- Search across term, data and tags; filters by category, status, tag and collection (active/archive); five sort orders; cursor pagination (max 100 per page).
- Race-safe duplicate prevention per user and category (409 `DUPLICATE_ENTRY` with the existing id).
- Soft delete that keeps learning history; `ENTRY_EDITED` events record which fields changed.
- Shared schemas `listEntriesQuerySchema`, `updateEntrySchema`, `normalizeTerm`, `buildSearchText`.
- Migration `20261129000400_entry_search_text`.
- 10 HTTP integration tests and 3 shared tests.

### Added — 2026-11-29 (Phase 2 authentication and settings, backend)
- Auth endpoints: register, login, logout, refresh (rotation + reuse detection), verify-email, resend-verification, forgot-password, reset-password.
- Account endpoints: `GET/PATCH /me`, `GET/PATCH /me/settings`, `GET /me/sessions`, `DELETE /me/sessions/:id`, `POST /me/password`, `DELETE /me`.
- Global auth guard (all routes private unless `@Public()`), argon2id hashing, console/SMTP email service, rate limiting.
- Shared Zod schemas for auth, profile and settings (`packages/shared/src/account.ts`) for reuse by the web app.
- Migration `20261129000300_auth_sessions` (refresh rotation columns, `learningLanguage`).
- 20 HTTP integration tests against PostgreSQL.

### Changed
- Error filter keeps domain error codes from `HttpException` responses (e.g. `EMAIL_TAKEN`).

### Added — 2026-11-29 (Phase 5.2 learning persistence)
- `LearningService`: transactional review submission (cycle update, schedule replacement, append-only attempt + events, status, optimistic `version` guard), idempotency keys with request hashing and concurrent-duplicate replay, mastery confirmation with stored evidence, daily queue, full entry history.
- PostgreSQL integration test harness (isolated schema per run, real migrations and triggers); 12 integration tests covering Journeys B, C and D, idempotency, concurrency, rollback, ownership, queue priority and append-only enforcement.
- Category seeding (`seedCategories`, `prisma/seed.ts`). CI now runs integration tests.

### Fixed
- Entry timeline order was nondeterministic when two events shared a timestamp (e.g. `entry_created` and `cycle_started`), which failed CI intermittently. Added `EntryEvent.seq` (migration `20261129000200_entry_event_seq`) and order by `(occurredAt, seq)`.

### Added — 2026-11-29 (Phase 0 / Phase 1 foundation)
- pnpm monorepo: `apps/api`, `packages/learning-engine`, `packages/shared`.
- `@vocab/learning-engine`: timezone-aware calendar scheduling, active Day 1/3/7/14/30 cycles, Difficult reinforcement, Forgotten recovery cycles, mastery confirmation, archive 7d/1m/3m/6m retention cycles, archive reactivation, daily review queue with spec priority ordering. 32 unit tests.
- `@vocab/shared`: category schemas (Expressions & Collocations, Phrasal Verbs, Common Mistakes), tag rules, AI output validation and no-overwrite merge. 8 unit tests.
- `apps/api`: NestJS foundation with validated environment config, Prisma service, health endpoints, consistent error envelope, Helmet, CORS, Swagger. 8 tests.
- Full Prisma schema for users, vocabulary, cycles, schedules, attempts, event history, practice, AI, notifications; initial migration plus database-level append-only triggers on review history. Verified against PostgreSQL 16.
- Project documentation: PROJECT_STATUS, ROADMAP, DECISIONS, architecture, database and learning-engine docs.
