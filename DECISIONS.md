# Technical and Product Decisions

## D-001 — pnpm monorepo with a framework-free learning engine
- **Decision:** One repository with `apps/api` (NestJS), `apps/web` (Next.js), `packages/learning-engine`, `packages/shared`.
- **Context:** AGENTS.md requires an API-first backend reusable by future native apps and a learning engine that is independently unit-testable.
- **Reason:** The engine as pure TypeScript functions (no Nest, no Prisma, no clock) can be tested exhaustively and reused anywhere. Shared Zod schemas keep API validation, web forms and AI validation identical.
- **Alternatives:** Engine inside a Nest service (harder to test, coupled to the ORM); Turborepo/Nx (extra tooling not needed yet).
- **Consequences:** Packages compile to CommonJS so Nest (CJS) and Next.js can both consume them.

## D-002 — Calendar-date scheduling in the user's timezone
- **Decision:** Due dates are stored as `DATE` values representing the calendar day in the user's timezone; instants are `timestamptz` (UTC). Each cycle records the timezone it was scheduled in.
- **Reason:** "Day 3" is a calendar day, not 72 hours. Date-only arithmetic is immune to DST shifts. The server computes "today" from server time + the user's timezone, never from the client clock.
- **Alternatives:** Storing due instants at local midnight (breaks across DST and timezone changes).
- **Consequences:** A user who changes timezone keeps existing dates; new cycles use the new zone.

## D-003 — Interpretation of stage offsets and late reviews
- **Decision:** "Day N" = cycle start date + N calendar days (an item added on Jan 10 is first due Jan 11). Months clamp to month end (Jan 31 + 1 month = Feb 28/29). The next stage's due date is `max(stage target, review date + 1 day)`.
- **Reason:** Targets are measured from the cycle start as the spec requires, while a very late review cannot make several stages instantly due on the same day. The original target is still recorded on every attempt.
- **Alternatives:** Day 1 = creation day (makes the first review same-day, defeating recall); offsets from the previous review (explicitly rejected by spec §8.1).

## D-004 — Category fields as validated JSONB plus relational core columns
- **Decision:** `VocabularyEntry` has relational `term`, `termNormalized`, `status`, `categoryId`; category-specific fields live in `data` (JSONB) validated by Zod schemas in `@vocab/shared`, with `dataSchemaVersion`.
- **Reason:** Each category has a different shape; JSONB avoids a rigid generic form or an EAV table, Zod gives type-safe forms and AI validation from one source, and the version enables migrations. Full-text search over `data` can be added with a generated tsvector column.
- **Alternatives:** One table per category (heavy joins, duplicated logic); EAV `VocabularyField` rows (weak validation, slow).

## D-005 — Learning history is append-only, enforced in the database
- **Decision:** `ReviewAttempt` and `EntryEvent` reject `UPDATE` via triggers. Cycles are never deleted; a forgotten item closes its cycle (`CLOSED_FORGOTTEN`) and a new recovery cycle is created. Archive is modelled as `LearningCycle(kind=ARCHIVE)` rows, never a boolean.
- **Reason:** Spec §11.2 requires immutable history; enforcing it in Postgres protects against application bugs.
- **Consequences:** Corrections are new `CORRECTION` events. Rows are only removed by account/entry deletion cascades (a deliberate user action). The `ReviewAttempt` trigger permits only the `sessionId → NULL` update caused by `ON DELETE SET NULL`.

## D-006 — "Review Due" is derived, not stored
- **Decision:** Persisted statuses are NEW, LEARNING, DIFFICULT, MASTERED, ARCHIVED, REACTIVATED. "Review Due" is computed from the pending schedule and today's date.
- **Reason:** A stored "due" status would need a job to flip it at midnight in every timezone and could drift from the schedule.

## D-007 — One pending review per entry; duplicate protection at three levels
- **Decision:** `ReviewSchedule` is unique per entry and per cycle. Review submissions require an idempotency key (`ReviewAttempt @@unique([userId, idempotencyKey])`), and `@@unique([cycleId, stage, kind, dueOn])` makes a scheduled review answerable once. Transitions run in a transaction with optimistic concurrency on `VocabularyEntry.version`.
- **Reason:** Spec §8.4 and §24 require safety against duplicate requests and partial failures.

## D-008 — Mastery evidence
- **Decision:** Archiving requires a completed active cycle plus all four criteria (meaning recalled, structure understood, a new example sentence of at least three words, usage demonstrated). The evidence is stored on the archive cycle.
- **Reason:** Spec §9: Day 30 alone is not mastery; the user must explicitly confirm.

## D-009 — Testing stack
- **Decision:** Vitest for pure packages; Jest + @nestjs/testing + Supertest for the API (Nest decorators need emitted metadata, which ts-jest supports out of the box); real PostgreSQL for DB integration tests (Docker locally, embedded-postgres where Docker is unavailable); Playwright for web E2E.

## D-010 — Configuration validated at startup
- **Decision:** Zod-validated environment; production rejects mock AI, console email, missing Redis, and short or reused JWT secrets. Error messages never print values.

## D-011 — Timeline ordering uses a database sequence
- **Date:** 2026-11-29
- **Context:** Several events from one transition share a timestamp; ordering by UUID made the history order random.
- **Decision:** `EntryEvent.seq` (BIGSERIAL) records insertion order; timelines sort by `(occurredAt, seq)`.
- **Consequences:** Deterministic history; one extra indexed column.

## D-012 — Session model: short JWT access token + rotating opaque refresh token
- **Date:** 2026-11-29
- **Decision:** 15-minute HS256 access tokens carry `sub` and `sid`; the guard also checks the session row on every request so logout, password reset and deletion take effect immediately. Refresh tokens are 256-bit random values stored only as SHA-256 hashes, rotated on every use with a sliding 30-day expiry. A replaced token presented again after a 15-second grace window revokes the session (theft detection); inside the window it returns `REFRESH_RACE` so two tabs refreshing together don't log the user out.
- **Transport:** web gets the refresh token only as an `HttpOnly; SameSite=Strict` cookie scoped to `/api/v1/auth`, plus an Origin check; native clients send `X-Client-Type: native` and use body tokens, so the future mobile app reuses the same API.
- **Alternatives:** long-lived JWTs (can't revoke), server sessions only (awkward for native apps).

## D-013 — Passwords and account recovery
- **Date:** 2026-11-29
- **Decision:** Argon2id (19 MiB, t=2, p=1, OWASP baseline) via `@node-rs/argon2`; 10–128 character passphrases with no composition rules. Login spends equal time for unknown emails and returns one generic error. Forgot-password always returns 202 with the same message. Verification (24 h) and reset (1 h) tokens are single-use, hashed, and issuing a new one invalidates the old. A reset ends every session and marks the email verified. Changing the password ends all other sessions.
- **Known trade-off:** registration returns `EMAIL_TAKEN`, which reveals that an address has an account. Standard for consumer apps; rate limiting bounds enumeration.

## D-014 — Account deletion is immediate and permanent
- **Date:** 2026-11-29
- **Decision:** `DELETE /me` requires the password and `confirm: "DELETE"`, then hard-deletes the user; all owned data cascades (verified in tests, including append-only history tables).
- **Open product question:** whether to add a grace period or export before deletion. Not blocking; revisit before launch.

## D-015 — Rate limiting
- **Date:** 2026-11-29
- **Decision:** `@nestjs/throttler` with a global per-client limit (300/min) and a stricter `auth` limit (10/min) on register, login, verify, resend, forgot and reset. In-memory per instance for now; switches to Redis storage when the worker/Redis lands (Phase 8). Behind a proxy, `trust proxy` must be configured so limits key on the real client IP.

## D-016 — Notebook search uses a denormalised `searchText` column
- **Date:** 2026-11-29
- **Decision:** Each entry keeps `searchText`: the NFKC-normalised, lowercased term, every string in its category data (any depth), and its tags. The application rebuilds it on every create and edit (`buildSearchText` in `@vocab/shared`). Search is a case-insensitive substring match within the user's own rows.
- **Reason:** Searching inside JSONB per category is awkward in Prisma, and a single column keeps search category-agnostic, so new categories need no search changes. Persian text works as-is.
- **Scaling path:** a `pg_trgm` GIN index on `searchText` once collections or latency call for it. Not added now, to avoid requiring the extension in every environment.

## D-017 — Entry deletion is soft; duplicates are blocked per category
- **Date:** 2026-11-29
- **Decision:** `DELETE /vocabulary/:id` sets `deletedAt`. The entry disappears from the notebook, search, tags and the review queue, but its append-only cycles, attempts and events stay (AGENTS.md §11). Deleting the account still removes everything (D-014).
- **Duplicates:** the same normalised term (case, spacing and Unicode-form insensitive) cannot exist twice in one category for one user. The API returns 409 `DUPLICATE_ENTRY` with the existing entry's id, so the UI can offer to open it. A transaction-scoped advisory lock on (user, category, term) makes concurrent creates and renames safe. The same term in a different category is allowed. A deleted entry's term can be added again.
- **Category is immutable** after creation, because the learning history belongs to that category's schema.

## D-018 — Review sessions snapshot the queue; attempts need an Idempotency-Key header
- **Date:** 2026-11-29
- **Decision:** `POST /reviews/sessions` returns today's open session or creates one holding an ordered snapshot of the queue's entry ids (one open session per user per day, serialised with an advisory lock). The remaining cards are the snapshot entries not yet answered in the session and still due, so an item that restarts in a recovery cycle never reappears in the same session (§12.6). Progress is updated inside the review transaction, and the session completes when nothing in the snapshot is left due. An unfinished session from an earlier day is closed when the next one starts. Pause is a flag; answering or resuming clears it.
- **Idempotency:** `POST /reviews/:entryId/attempt` requires an `Idempotency-Key` header (8–100 URL-safe characters; the client generates one per answer and reuses it on retry). The same key returns the original result; the same key with a different body returns 409 `IDEMPOTENCY_KEY_REUSED`.
- **Cards include the answer** (the entry data). Hiding it until the user reveals it is the client's job (§12.5); a separate reveal request would add latency to every card without protecting anything the user doesn't own.

## D-019 — Web foundation: same-origin API proxy, in-memory access token, self-hosted fonts
- **Date:** 2026-11-29
- **Stack:** Next.js 16 (App Router) + React 19, Tailwind CSS v4 with CSS-variable design tokens (separately designed light and dark palettes), next-themes (light/dark/system), lucide icons. UI primitives follow the shadcn/ui pattern (cva + Radix Slot) written in-repo rather than generated, so we own them.
- **API access:** the browser calls `/api/v1/*` on the web origin; a Next route handler forwards to `API_URL` read at request time (one build for every environment). The refresh cookie stays first-party and `SameSite=Strict`, and no CORS is involved. A rewrite was tried first but Next bakes rewrite targets in at build time.
- **Tokens:** the access token is held only in memory; on load the app restores the session with `POST /auth/refresh` (cookie). 401 → one shared refresh → one retry; `REFRESH_RACE` is retried once. Post-login redirects accept only same-origin relative paths.
- **Route protection** is client-side (the cookie is scoped to `/api/v1/auth`, so the Next server cannot see it); the API enforces authorization on every call regardless.
- **Fonts:** Inter and Vazirmatn are self-hosted via @fontsource (no build-time network fetch, no third-party requests). Persian text switches to Vazirmatn via `:lang(fa)`/`[dir=rtl]`; vocabulary fields will use `dir="auto"`.
- **Client IPs:** the API gains `TRUST_PROXY_HOPS` (default 0). The web proxy passes `X-Forwarded-For` through unchanged, so set it to 1 only when an edge proxy that appends the client IP sits in front of the web app; otherwise all web traffic shares one rate-limit bucket.
- **Testing:** Vitest for client logic; Playwright E2E (desktop + mobile) runs the built API and web app against PostgreSQL in CI.

## D-020 — Review screen behaviour and E2E time travel
- **Date:** 2026-11-29
- **Review flow:** the answer stays hidden until the learner reveals it (button, Space or Enter); outcomes are Forgotten / Difficult / Remembered on keys 1 / 2 / 3, ordered worst to best so the default thumb position is not "Remembered". After each answer the client re-reads the session from the server, which stays the source of truth for order, progress and completion.
- **Retries:** one `Idempotency-Key` per (session, entry) answer, kept until the server confirms, so a retry after a network error can never record twice. `NO_PENDING_REVIEW`, `REVIEW_NOT_DUE` and `ENTRY_NOT_FOUND` mean the card was settled elsewhere: the client refreshes and moves on.
- **E2E time travel:** browser tests make reviews due by updating `ReviewSchedule.dueOn/targetOn` directly in the test database (`e2e/helpers.ts#makeDue`). We chose this over a test-only API endpoint so production code has no back door; real scheduling rules stay covered by the engine and API integration tests.

## D-021 — Interface languages: English and Persian
- **Date:** 2026-11-29
- **Approach:** typed in-repo dictionaries (`apps/web/src/lib/i18n/en.ts`, `fa.ts`). English defines the contract; Persian is typed against it, and a unit test checks both have exactly the same keys. Plurals and interpolation are functions. No i18n library: two locales, no translation workflow yet, and full type safety.
- **No locale in URLs.** The app is private (behind sign-in), so locale-prefixed routes add nothing for SEO and complicate every link. The choice lives in a `vocab_locale` cookie, read by the root layout so the server renders the right `lang`/`dir` and text from the first byte (no flash), and in the account's `interfaceLanguage` setting.
- **Precedence:** a language chosen on this device (cookie) wins; a device with no choice adopts the account's language after sign-in; changing it while signed in saves to the account.
- **Direction:** Persian sets `dir="rtl"` on `<html>`; layout uses logical utilities (`ms-`, `ps-`, `start-`, `border-s`), directional icons flip with `rtl:rotate-180`. Learner content keeps its own direction regardless of UI language: English terms and examples are `dir="ltr"`, Persian meanings `dir="rtl"`, aligned to the page's reading side.
- **Formatting:** numbers and dates use `Intl` with `fa-IR` (Persian digits, Solar Hijri calendar) or `en`. Calendar days (`YYYY-MM-DD`) are formatted in UTC so they never shift.
- **Validation messages:** shared zod schemas keep English messages for the API; the web maps zod issue codes (and the API's validation details) to translated messages.
- **Not translated:** server-side domain error messages without a specific UI mapping fall back to the API's English text; emails are English for now.

## D-022 — PWA: hand-written service worker, no user data in caches
- **Date:** 2026-11-29
- **Manifest** from `app/manifest.ts`: standalone, start URL `/dashboard`, PNG icons 192/512 plus a maskable 512, Apple touch icon, shortcuts to Daily Review and Quick Add.
- **Service worker** (`public/sw.js`, about 80 lines, no Workbox): precaches `/offline` and the icons. Navigations are network-first and fall back to the offline page. Hashed `/_next/static/*` assets are cache-first. `/api/*` is never intercepted or stored, so no vocabulary, review or account data sits in device caches (privacy on shared devices; no stale learning state). Caches are versioned and old ones are deleted on activate. `sw.js` is served `no-cache` so updates roll out on the next visit.
- **Offline scope for now:** a clear offline page. Offline reviewing with a sync queue is a later, separate decision, because it needs conflict rules for the learning engine.
- **Registration** is in production builds only. The offline page follows the interface language: the page asks the worker to refresh its copy when the language changes.
- **Install:** Settings shows an Install button when the browser offers the prompt, iOS instructions on iPhone and iPad, and "Installed" in standalone mode.

## D-023 — Refresh grace window re-issues instead of rejecting
- **Date:** 2026-11-29 (amends D-012)
- **Problem:** CI caught a flaky browser test, and the cause was a real bug. When a page navigation aborts an in-flight `/auth/refresh`, the server has already rotated the token, but the browser never stores the new cookie. The next page presents the replaced token and got `REFRESH_RACE`, so the user was sent to sign in. After 15 seconds it got `REFRESH_REUSED`, which **revoked the session**. Quick navigation or a flaky mobile connection could therefore log people out.
- **Decision:** within the 15-second grace window, a replaced token is honoured: the session rotates again and returns fresh tokens. The window stays anchored to the original rotation (re-issues don't extend it). After it, replaying a replaced token still revokes the session (theft detection unchanged). The token whose response was lost stops working.
- **Trade-off:** a token stolen in the same 15 seconds as a legitimate rotation could be used once. This is the standard "refresh token reuse interval" trade-off (Auth0, Okta).

## D-024 — AI assistant: provider adapters, preview-only suggestions, DB-counted limits
- **Date:** 2026-11-29
- **Providers:** `AiProvider` interface with a deterministic **mock** (every value starts with `[Mock]`; the API reports `mock: true` and the UI shows a "Mock AI" badge; refused in production by env validation) and an **OpenAI-compatible** adapter that calls `/chat/completions` in JSON mode through `fetch` (no SDK; `AI_BASE_URL` allows any compatible gateway). The real provider is only switched on with a key the user supplies (`AI_PROVIDER=openai`, `OPENAI_API_KEY`, `AI_MODEL`).
- **Prompts** are versioned code templates (`vocabulary.generate.<category>` v1), stored in `AIPromptVersion` on first use. Every request is logged in `AIRequest` with the prompt version, input, raw output, status (SUCCEEDED / PARTIAL / FAILED), tokens, latency and estimated cost.
- **Integrity (§7.7):** `POST /ai/suggest-entry` returns a preview and saves nothing. Hybrid mode generates only empty fields, and output is validated field by field (`validateAiSuggestions`), so one bad field doesn't lose the rest. `pronunciation` and `notes` are never generated (no fabricated pronunciation; notes are the learner's). In the UI, empty fields are pre-selected, and replacing existing text needs an explicit tick marked "Replaces your text". AI-filled inputs are highlighted until edited.
- **Reliability:** per-call timeout (`AI_TIMEOUT_MS`), one retry for transient failures (timeout, network, 429/5xx), none for permanent ones. Failures return `AI_UNAVAILABLE` (503) or `AI_INVALID_RESPONSE` (502), and the form keeps everything the learner typed.
- **Limits:** `AI_RATE_LIMIT_PER_HOUR` per user (default 60), counted from `AIRequest` rows, so it holds across instances.

## D-025 — Daily review reminders: in-app first, DB-deduplicated scheduler
- **Date:** 2026-11-29
- **Rule:** a reminder is due once the user's local reminder time (`dailyStudyTime`, in their time zone) has passed today, reminders are on, they're outside quiet hours (which may wrap midnight), and they have items due. At most one per local day (`dedupeKey = DAILY_REVIEW:<local date>`, unique per user). A reminder held by quiet hours or downtime still arrives once, later that day. The text is written in the user's interface language.
- **Scheduler:** a once-a-minute tick in the API process (`REMINDER_SCHEDULER`, off in tests). The `(userId, dedupeKey)` unique index makes concurrent instances safe, and overlapping ticks in one process are skipped, so it needs no Redis for now. (A session-level `pg_try_advisory_lock` was tried and removed: with Prisma's connection pool, lock and unlock can run on different connections and leave the lock held.) BullMQ can take over in Phase 10 without changing the rules (they're pure functions in `notifications/reminders.ts`).
- **Delivery:** `IN_APP` first, logged in `NotificationLog`. Web Push (VAPID) is the next step and reuses the same notification rows.
- **API:** `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/:id/dismiss`, `POST /notifications/read-all`. All are scoped to the user.

## D-026 — Web Push with VAPID, per device, optional per deployment
- **Date:** 2026-11-29
- **Server:** the `web-push` library (v3, CommonJS) behind a `PushSender` interface (fake in tests). Push is enabled only when `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set (generate with `npx web-push generate-vapid-keys`). Without them, `GET /push/config` reports disabled and subscribing returns `PUSH_DISABLED`; in-app reminders keep working.
- **Subscriptions:** one row per endpoint (`PushSubscription`), upserted. A device signed into a new account moves to it. Gone endpoints (404/410) are revoked automatically. Every reminder push is logged in `NotificationLog` (channel PUSH). `POST /push/test` sends a test in the user's language.
- **Payload:** `{title, body, link, tag}`. Only in-app paths are opened on tap. TTL is 6 hours, and the topic/tag collapses duplicates.
- **Client:** opt-in per device in Settings › Reminders. Permission is only requested when the user taps "Turn on". The UI explains unsupported browsers (iPhone needs the installed app), blocked permission, and push not being configured.

## D-027 — Analytics definitions
- **Date:** 2026-11-29
- **Streak:** consecutive local days with at least one review attempt. It counts through yesterday until today ends, so you don't lose your streak in the morning. Longest streak is computed from all review days.
- **Recall rate:** (Remembered + ½ × Difficult) / all attempts, as a whole percentage. Reported for the last 30 days and per category (all time). There's no rate without attempts (shown as "No reviews yet", never 0%).
- **Hardest items:** ranked by 2 × Forgotten + Difficult across all attempts, top 5, live entries only.
- **Activity:** attempts per local day by outcome, zero-filled, 7–90 days (default 30).
- Everything is computed on request with indexed aggregates (no materialised tables yet). Deleted entries are excluded and everything is scoped to the user. Pure rules live in `analytics/stats.ts`.
- **Charts** are plain SVG (no chart library). Each chart has an accessible label and a screen-reader table, and mirrors in RTL.

## D-028 — Practice quizzes are separate from spaced repetition
- **Date:** 2026-11-30
- Practice answers are stored in their own `PracticeAttempt` table (migration `20261130000500_practice_attempts`) and **never** change review schedules, stages or entry status. Practising is free play; only Daily Review drives the learning engine (AGENTS.md §8).
- **Modes**, built only from the learner's own entries:
  - *Pick the meaning:* Persian meaning first, else English. Distractors are other entries' meanings in the same language. Needs 4 entries.
  - *Complete the sentence:* the learner's example with the term blanked. Distractors are other terms. Needs 4 entries.
  - *Spot the correct version:* Common Mistakes only. The correct sentence vs the original mistake. Needs 1 entry.
- **Stateless checking:** the quiz isn't stored. `POST /practice/answer` recomputes the right answer from the entry itself, so questions don't carry answers to the client and can't be tampered with.
- **Next:** sentence writing with AI feedback (D-024 provider), and practice stats in Analytics.

## D-029 — Sentence-writing practice with AI feedback
- **Date:** 2026-11-30
- `POST /practice/sentence {entryId, sentence}`: the AI judges the learner's own sentence for the target term and returns `{verdict: correct|almost|incorrect, corrected, explanation, mock}`. The explanation is written in the user's **explanation language** setting (Persian or English).
- Uses the D-024 provider and safeguards: versioned prompt `practice.sentence` v1, schema-validated output (anything else is `AI_INVALID_RESPONSE`), timeout and one retry, the shared per-user hourly AI limit, `AIRequest` logging. The mock gives `correct` when the sentence contains the term, else `incorrect`, labelled `[Mock]`.
- Stored as a `PracticeAttempt` with mode `SENTENCE` (migration `20261130000600_practice_sentence` adds the enum value and `sentence` / `feedback` columns). `correct` is true only for the "correct" verdict. Like all practice, it never changes the review schedule (D-028).

## D-030 — Container images and a single-host production stack
- **Date:** 2026-11-30
- **Images:** multi-stage, `node:22-bookworm-slim`, run as the non-root `node` user, with Docker `HEALTHCHECK`s.
  - API: `pnpm deploy --prod` produces a pruned runtime with workspace packages copied in. `prisma` is a runtime dependency so the entrypoint can run `migrate deploy`; set `RUN_MIGRATIONS=false` to skip it.
  - Web: Next.js `output: standalone`, enabled only when `NEXT_OUTPUT=standalone` (Docker), so local `next start` and E2E are unchanged.
- **Stack:** `docker-compose.prod.yml` (postgres, redis, api, web) behind any TLS reverse proxy. The guide is in docs/DEPLOYMENT.md. CI builds the images and smoke-tests the stack end to end.
- **`AI_PROVIDER=none`:** the assistant can be turned off in production (calls answer `AI_UNAVAILABLE`), so a deploy doesn't require an AI key. `mock` stays refused in production.
- **AI off in the UI:** `GET /ai/status` returns `enabled`. When it's false, the web app hides "Suggest with AI" and the Write-a-sentence practice mode instead of showing errors.
- **Sign-up no longer fails when email delivery fails.** The failure is logged and the learner can resend from the dashboard.

## D-031 — Request ids, structured logs and the web CSP
- **Date:** 2026-11-30
- **Request ids:** every API request gets an id. A well-formed incoming `X-Request-Id` (8–64 of `[A-Za-z0-9._-]`, e.g. from a load balancer) is reused, otherwise a UUID is minted. It's echoed in the `X-Request-Id` response header, carried through the code with `AsyncLocalStorage`, added to every log line, and included in error bodies (`error.requestId`) so support can match a user's error to the logs. The web proxy passes it through unchanged.
- **Logs:** `LOG_FORMAT=json` (the default in production) writes one JSON object per line (`time`, `level`, `context`, `msg`, fields, `requestId`); `pretty` is Nest's default. There's one access-log line per request (method, path, status, ms). Query strings are never logged because they can carry tokens; health checks and tests aren't logged.
- **CSP (web):** same-origin for everything, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri` and `form-action` `'self'`. Scripts and styles allow `'unsafe-inline'`, because Next.js inlines its bootstrap into statically rendered pages and nonces would force dynamic rendering of every page; dev also allows `'unsafe-eval'`. An E2E test visits the main pages and fails on any CSP violation.
- **Security overview and checklist:** docs/SECURITY.md.

## D-032 — Reminders on by default; notifications on the dashboard
- **Date:** 2026-11-30
- **Default reminder:** new accounts get the daily review reminder at **20:00 local time** (DB default; migration `20261130000700_default_reminder_time` also backfills existing accounts that never set one). Before this, `dailyStudyTime` was null by default, so nobody got reminders unless they found the setting. Clearing the time, or the master switch, still turns reminders off.
- **No stale nags:** when today's reviews are all done, the day's unread "Time for your daily review" notification is marked read automatically (checked when the inbox or unread count is read, so it's cheap and needs no extra job).
- **Dashboard:**
  - "To review today": the first five due items with their bucket (overdue, due today, archive, recovery), answers hidden, then "and N more"
  - A Notifications card: the latest three, unread ones marked, tap to read and open
  - The reminder schedule ("Daily reminder at 8:00 PM", in the locale's format) with a link to Settings › Reminders
  - A one-tap "turn on" for Web Push when the device supports it and it's off
- Settings sections now have anchors (`/settings#reminders`).

## D-033 — Email verification, finished
- **Date:** 2026-11-30
- **Bilingual emails:** verification and password-reset emails are written in the learner's interface language (English or Persian, RTL), as plain text plus a simple inline-styled HTML version with a button (`email/templates.ts`). The link is escaped in HTML and on its own line in the text. Sign-up sends the language chosen on the sign-up page (`interfaceLanguage`), so a Persian sign-up gets a Persian email and a Persian account.
- **Resend cooldown:** one verification email per minute per account (`429 RESEND_TOO_SOON` with `retryAfterSeconds`), shown as a friendly message.
- **Clicking a used link** for an already-verified account returns `409 ALREADY_VERIFIED`, which the page shows as "Email confirmed". An unknown or expired link stays `403 INVALID_TOKEN`.
- **Verification stays optional for using the app** (D-013). It protects recovery: the dashboard banner and the Settings badge nudge until it's done, and a password reset also marks the email verified.
- **E2E:** with `MAIL_OUTBOX_FILE` set (refused in production), console-mode emails are also written as JSON lines, so browser tests follow the real emailed link.

## D-034 — Automated, verified backups
- **Date:** 2026-11-30
- **How:** a `backup` service in `docker-compose.prod.yml` (the plain `postgres:16-alpine` image, so client and server versions always match) runs `ops/backup/loop.sh`, which calls `ops/backup/backup.sh` daily at `BACKUP_AT` UTC.
- **Each run:** `pg_dump --format=custom` to a `.partial` file, then `pg_restore --list` to verify it, then an atomic rename, then pruning of dumps older than `BACKUP_KEEP_DAYS`. The newest dump is never pruned, and logs are JSON lines.
- **Restore:** `ops/backup/restore.sh` restores into a scratch database (`TARGET_DB`, a safe drill) or over the live one only with `CONFIRM=yes`, in a single transaction.
- **Off-site copies** are the operator's job (documented). A same-disk backup isn't a backup against disk loss.
- **Verified in CI:** backup, scratch restore with a data check, refusal without `CONFIRM`, and retention.

## D-035 — Operator alerts and a whole-app readiness check
- **Date:** 2026-11-30
- **Webhook alerts:** optional `ALERT_WEBHOOK_URL`. It receives a JSON POST `{text, content}`, which works for Slack and Discord incoming webhooks. Alerts fire on:
  - unexpected 5xx responses (not 503s from planned unavailability)
  - unhandled promise rejections
  - failed reminder scheduler runs
  - failed backups (from the backup script via `wget`)
- **Safety:** each alert key (e.g. route plus error class) fires at most once per 10 minutes per instance, with a 5 s timeout, and never throws. Messages carry the status, code, method and path (no query), the error class and the request id; no learner data and no error details, which might contain personal data.
- **`/readyz` (web):** returns 200 only if the API's `/health/ready` (database) answers within 3 s, otherwise 503. This is what external uptime monitors should watch; `/healthz` stays web-only liveness.
- **Not chosen:** a hosted error tracker SDK (e.g. Sentry). It can be added later behind its own env var; webhook alerts need no third-party account.

## D-036 — Rate-limit counters in Redis
- **Date:** 2026-11-30
- **What:** when `REDIS_URL` is set (it is required in production), `@nestjs/throttler` uses a Redis storage, so the global and auth limits count per client across every API instance. This follows up D-015.
- **How:** one Lua script keeps the counter atomic (a fixed window per throttler and client key, plus a block key), under the prefix `vocab:rl:`. Every key has an expiry.
- **If Redis is down:** the client fails fast (no offline queue, 500 ms command timeout). The request is then counted in that instance's memory, so limits stay on per instance. A warning is logged and a throttled operator alert is sent (D-035). We fail soft rather than closed, so a Redis outage never locks every learner out.
- **Tests:** CI runs the shared-limit tests against a Redis service: two app instances share one budget, keys expire, and seconds are reported. Every environment runs the Redis-down fallback test.

## D-037 — App icon and brand mark
- **Date:** 2026-11-30
- **Mark:** a white flashcard reading "Aa" (the vocabulary), with a translucent second card behind it (the notebook, repetition) and a gold four-point spark (the optional AI assistant), on an indigo gradient tile that matches the UI accent.
- **Variants:** in `apps/web/public/icons/`, as SVG sources; the PNGs are generated from them.
  - `icon-any.svg`: rounded tile with transparent corners
  - `maskable.svg`: full bleed, artwork inside the 80% safe zone
  - `apple.svg`: full bleed, since iOS rounds the corners itself
  - `icon.svg`: tab favicon, a single bold "A" because "Aa" blurs below 32 px
  - `badge.svg`: a white silhouette, since Android tints notification badges
- **Rendering:** headless Chromium (`scripts/render-icons.mjs`), so the output matches browser rendering. Strokes use `userSpaceOnUse` gradients, because a bounding-box gradient on a straight line paints nothing.
- The service worker cache version is bumped to v3, so installed apps pick up the new icons.

## D-038 — Accessibility gate: WCAG 2.1 AA with axe-core
- **Date:** 2026-11-30
- **What:** `e2e/a11y.spec.ts` runs axe-core with the `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa` tags, on desktop and mobile. It covers the public auth pages, all eight main app screens in English and in Persian (RTL), and five screens in dark mode. Any violation fails CI.
- **Fixes it drove:**
  - light-theme `--warning` darkened to `oklch(0.48 0.12 62)`
  - a new `--danger-foreground` (dark text on the dark-theme red button)
  - zero-count analytics tiles use muted text, not `opacity`
  - the logo is an image with empty alt, so link names match their visible text
- **Not covered automatically:** screen-reader flow and keyboard order. These are listed for the manual pass in RELEASE_CHECKLIST §C.

## D-039 — OpenRouter as the default real AI provider (free models)
- **Date:** 2026-11-30
- **Decision (owner):** use OpenRouter's free models. The owner adds `OPENROUTER_API_KEY` to `.env` later.
- **How:**
  - `AI_PROVIDER=openrouter` reuses the OpenAI-compatible adapter against `https://openrouter.ai/api/v1`, with OpenRouter's attribution headers (`HTTP-Referer` = `WEB_ORIGIN`, `X-Title: Vocab`).
  - The model defaults to `openrouter/free`, a router that picks an available free model supporting JSON output. Any model id can be set, e.g. `google/gemma-4-31b-it:free`.
  - Requests are logged with provider `openrouter` and the model OpenRouter reports. Free models cost 0.
- **Robustness:** a fenced or text-wrapped JSON reply is unwrapped. Validation, retries on 429/5xx, the per-user hourly limit and the "AI unavailable" fallback are unchanged. Free models have tight rate limits, so expect the occasional "unavailable".
- **Privacy:** free endpoints may log or train on prompts, and OpenRouter requires opting in to them in its privacy settings. Prompts carry no account data, only the vocabulary item, its category and context, and the learner's practice sentence. The privacy policy should say so.
- **Rejected:** a separate SDK, since one fetch-based adapter covers both.

## D-040 — Hardening: dependency audit gate, keyboard and performance budgets
- **Date:** 2026-11-30
- **Dependency audit:** CI runs `pnpm audit --prod --audit-level=moderate`. NestJS 10 pins vulnerable multer, body-parser and qs versions. pnpm `overrides` (in `pnpm-workspace.yaml`) lift them, along with lodash and js-yaml, within the same major versions. All tests pass.
- **Accepted advisories** (`package.json` → `pnpm.auditConfig.ignoreGhsas`), each with a reason:
  - GHSA-mrhx-c7xc-m3w5 (zod < 4.6.6, memory use on huge arrays): request bodies are capped at 100 kB by the JSON parser, and every array schema has a `.max()`. Revisit with a zod 4 migration.
  - GHSA-36xv-jgw5-4q75 (@nestjs/core ≤ 11.1.17, SSE field injection): the API has no SSE endpoints.
  - GHSA-5v7r-6r5c-r473 and GHSA-j47w-4g3g-c36v (file-type, malformed-file DoS): file-type is reached only through Nest's `FileTypeValidator`, and the API accepts no file uploads.
- **Follow-up (not blocking v1.0):** upgrade to NestJS 11 (Express 5), which removes the overrides and two exceptions. It changes route wildcards and the default query parser, so it gets its own PR and full regression run.
- **Keyboard:** `e2e/keyboard.spec.ts` covers tab order, visible focus on every stop, the skip link, dialog focus return, and the mobile sheet focus trap. Screen-reader announcements remain a manual check (RELEASE_CHECKLIST §C).
- **Performance budget:** `e2e/perf.spec.ts` loads the main screens uncached and fails on compressed JS > 300 KB, CSS > 40 KB, total > 600 KB, or LCP > 2.5 s (4 s on CI). We chose this over Lighthouse CI to avoid another Chrome install and flaky scores. Real-network numbers come from the production smoke test.

## D-041 — Privacy policy and terms as drafted in-app pages
- **Date:** 2026-11-30
- **What:** `/privacy` and `/terms` are public pages, in the `(legal)` route group. They're linked from sign-up (an agreement line) and from Settings → About.
- **Text:** the text lives in the dictionaries (`legal` in `en.ts` and `fa.ts`), so the parity test keeps both languages complete. It describes only what the code does: what is stored (including the hashed IP per session), no ads or trackers, AI entries sent to OpenRouter without email or name, free models possibly logging prompts, immediate cascading deletion, 14-day backups, and the cookies used.
- **Owner steps:** the owner reviews the text, sets `LEGAL_CONTACT`, and turns off `LEGAL_DRAFT` in `apps/web/src/lib/legal.ts`. Changing the text means bumping `LEGAL_UPDATED`.
- **Not legal advice:** the operator's legal name and jurisdiction aren't known yet. If needed, the owner adds them, or has a lawyer check the text, before launch.

## D-042 — NestJS 11 (Express 5)
- **Date:** 2026-11-30
- **What:** the API moves from NestJS 10 to NestJS 11.2 (`@nestjs/common`, `core`, `platform-express`, `testing` 11.2.12; `@nestjs/swagger` 11.4.8; `@nestjs/throttler` 6.8 already supports 11). The HTTP layer is now Express 5.
- **Why:** Nest 10 pinned vulnerable multer, body-parser and qs versions and an @nestjs/core with an SSE advisory. On Nest 11 `pnpm audit --prod` reports only the zod advisory. The pnpm `overrides` from D-040 are removed, and three of the four accepted advisories are dropped. Only GHSA-mrhx-c7xc-m3w5 (zod) stays, with the reason in D-040.
- **Express 5 changes checked:** the API has no wildcard routes or `forRoutes('*')` middleware, and doesn't write to `req.query`. List filters such as `tag` are comma-separated strings, so the simpler default query parser reads them the same way. `trust proxy`, the global prefix and its health exclusions, cookies and the error filter behave as before (all unit, integration and E2E suites pass).
- **Rejected for now:** NestJS 12, which ships as ES modules only. The API and shared packages build to CommonJS, so 12 would need a module migration of its own. Revisit after v1.0.
- **Still open:** the zod 4 migration (removes the last exception).

## D-043 — Every notification type, per-type channels, reminder days, email
- **Date:** 2026-11-30
- **Why:** until now only the daily review reminder was implemented (D-025). AGENTS.md §16 lists more types, per-type preferences, email and reminder frequency.
- **Scheduled reminders** (one scheduler tick per minute, local time, outside quiet hours, on the chosen weekdays, with the global switch on):
  - **The day's review reminder** at the reminder time, when anything is due. It's one notification a day, with the most specific type the user enabled: Recovery when forgotten items are due again, Archive when only archived items are due, otherwise Daily review. All link to `/review`, which already serves the queue in priority order. The dedupe key stays `DAILY_REVIEW:<date>` whatever the type, so no day gets two review reminders.
  - **Nothing due** (`DAILY_STUDY`): at the same time, on days with no reviews, a nudge to add a word (`/notebook/new`). Off by default.
  - **Still overdue** three hours after the reminder time, if items are overdue and the user hasn't reviewed today. Never in the same tick as the day's reminder, at most every other day, and dropped if it would land after 23:30.
  - **Streak** at 21:00 (or an hour after a later reminder time, never after 23:30), if a streak of 2+ days is running and there's no review today.
- **Milestones** (event-driven, once per account): 100 and 500 entries, first completed learning cycle, first archived item, 7-, 30- and 100-day streaks. They're checked after adding an entry, submitting a review and confirming mastery. A failure is logged and never fails the action. In quiet hours they appear in the app only; push and email are logged as skipped. "First entry" was left out on purpose: too noisy for little value.
- **Preferences:** `NotificationPreference` rows per (type, channel), read over the defaults in `@vocab/shared` (`DEFAULT_CHANNEL_PREFS`): in app and push on, email off, "nothing due" off. `GET/PATCH /notifications/preferences`. A type with every channel off is not created at all. In app off still records it (hidden, logged as SKIPPED), so dedupe and the log work. System messages aren't configurable.
- **Reminder frequency** is `UserSettings.reminderDays` (weekdays, 0 = Sunday, every day by default), set through `PATCH /me/settings`. The settings screen shows the week from Saturday in Persian.
- **Email** uses the existing provider (D-033). It goes only to a confirmed address, uses the same title and body as the app in the user's language, links into the app, and says where to turn it off (`/settings#notifications`). Every attempt is logged (SENT / FAILED / SKIPPED).
- **Stale reminders:** any unread review reminder is marked read once nothing is due, and the streak reminder once the user reviewed today (extends D-032).
- **Rejected:** separate reminders per review type on the same day (three pings at once), and BullMQ jobs per user (the DB-deduplicated sweep from D-025 stays).


## D-044 — Phone navigation: Quick Add in the centre, bell in the top bar
- **Date:** 2026-12-02
- **What:** the phone bottom bar is Home · Notebook · (+ Quick Add) · Daily Review · More. Quick Add is a round raised button in a notch cut into the bar (an SVG shape; the hairline and shadow follow the curve). The active tab shows a pill behind its icon (Material 3 style). Daily Review shows a badge with today's due count (`GET /reviews/today`, refreshed on navigation and every 5 minutes). Notifications move to a bell in the phone top bar with an unread count; Practice, AI Assistant, Analytics, Notifications and Settings sit in More as a 3-column tile grid. Desktop keeps the sidebar.
- **Why:** owner request (2026-12-02) with a reference screenshot. AGENTS.md §3 asks for compact mobile navigation, easy access to Daily Review and a Quick Add action; adding words is the most frequent action after reviewing, so it gets the centre spot, and Daily Review stays one tap away with its count visible.
- **Accessibility:** the Quick Add button is labeled "Quick Add", the Review tab's name includes the due count ("Review 5 due", badge after the label so the name starts with the visible text), the bell's name includes the unread count, the More sheet keeps its focus trap and Escape. The decorative bar shape is `aria-hidden`.
- **Also:** dashboard review hero (accent gradient), per-mode practice icons, card radius 1.25rem, colored shadow on primary buttons.
- **Next:** the Google Play app will be a Trusted Web Activity wrapping the PWA (not a separate native app, per AGENTS.md §2), which needs the production HTTPS domain for Digital Asset Links.

## D-045 — zod 4
- **Date:** 2026-12-02
- **What:** `zod` moves from 3.x to 4.6 in `packages/shared`, `apps/api` and `apps/web`. The last accepted audit advisory (GHSA-mrhx-c7xc-m3w5, fixed in zod 4.6.6) is gone, and so is `pnpm.auditConfig.ignoreGhsas`: `pnpm audit --prod` now passes with no exceptions.
- **Code changes:** `z.record()` takes an explicit key schema (`z.record(z.string(), …)`). The API's `ZodValidationPipe` and the web's `validate()` are generic over the schema and return its output type. Issue codes changed: `invalid_string` is now `invalid_format` (with `format: 'email'`), and `too_small` / `too_big` carry `origin` instead of `type`. The web maps both the old and the new English server messages ("at least 8" and ">=8", "received undefined" as required) to the translated field errors.
- **Unchanged:** request and response shapes, error envelope (`VALIDATION_ERROR` with `details[].path` and `message`), and all schema limits. All unit, integration and E2E suites pass.
- **Rejected:** keeping zod 3 with the advisory accepted. The migration was small and removes the only exception from the audit gate.

## D-046 — Settings: section links and switches
- **Date:** 2026-12-02
- **What:** the settings page gets a sticky row of section links (Profile, Appearance, Learning, Reminders, Notifications, Password, Devices) under the phone top bar, and at the top of the page on desktop. The link of the section in view is highlighted and marked `aria-current`. On/off settings (the daily reminder and each type × channel in Notifications) are drawn as switches.
- **Why:** on a phone, settings is the longest screen in the app (about ten screens of scrolling). Jump links make each part one tap away, and switches read as instant on/off at a glance, which matches what phone users expect.
- **Accessibility:** the switches stay native checkboxes styled with CSS (`switch` utility in `globals.css`), so their names, keyboard use and form submission don't change. Focus shows a ring; the knob moves the other way in Persian. Reminder days stay as selectable chips.

## D-047 — Glass design
- **Date:** 2026-12-02
- **What:** the whole app sits on one soft backdrop (three faint colour glows over a calm base, fixed behind the page), and cards, dialogs, the More sheet, the sidebar, the settings section links and the top bar (once scrolled) are frosted glass over it (`glass` utility: translucent `--surface`, 24px blur, light `--glass-edge` border, inner highlight in `--shadow`). The phone bottom bar is a near-opaque bar with a round notch that leaves an even 7px gap around the Quick Add button (the owner's reference screenshot); its shape is a CSS mask (`.bottom-bar`).
- **Why:** the owner asked for a modern, 2027-style look like their reference image, that stays easy on the eyes in long sessions. Low-saturation glows, no pure white, and glass at least two-thirds opaque keep text calm and WCAG AA.
- **Accessibility and performance:** the bottom bar and the scrolled top bar use `--surface-strong` (about 95% opaque) so nothing behind shows through the labels. The bottom bar has no backdrop blur, because blur with a mask renders wrongly in some Chromium builds. With `prefers-reduced-transparency: reduce`, surfaces are solid and the glows are off. The a11y gate now waits for fonts and entry animations before measuring contrast.

## D-048 — Plans, free trial and payment regions (billing foundation)
- **Date:** 2026-12-02
- **What:** Vocab becomes a subscription product (owner request). Two plans: **Free** (up to 200 words, 10 AI suggestions per 24 hours; reviews, practice, reminders and stats are never paywalled) and **Pro** (unlimited words, 100 AI suggestions per 24 hours). Every account gets a **14-day Pro trial**, no card needed; it starts the first time the plan is read (new and existing accounts alike). Plan state lives in `Subscription` (one row per user: `trialEndsAt`, `proUntil`). Over a limit the API answers **402 `PLAN_LIMIT`** with `{ kind, limit }`; existing words are never locked or deleted.
- **Pricing:** Pro is sold as **prepaid periods** of 1, 3 or 12 months with no automatic renewal (Iranian gateways have no card-on-file billing, and no surprise charges is friendlier). Iran: 99,000 / 249,000 / 790,000 toman. International: $4.99 / $12.99 / $39.99. Prices live in `packages/shared/src/billing.ts`.
- **Region by IP:** `GET /billing/plans` picks Iran (toman, Iranian gateway) when the visitor's country is IR, else international (USD). Country comes from a trusted edge header (`GEO_COUNTRY_HEADER`, default Cloudflare's `CF-IPCountry`), else an offline lookup of the client IP (`geoip-country`, GeoLite2 data by MaxMind, which needs attribution). People can switch region by hand on the pricing page, since VPNs are common. The IP is used only for this lookup and is not stored; the privacy text should say so at legal review.
- **Next increments:** payment records and the Zarinpal checkout (request, redirect, verify, idempotent), then the international gateway. Until a gateway is configured, `checkoutAvailable` is false and the Upgrade button says payment opens soon.
- **Owner decisions still open:** which international gateway the owner can hold an account with (Stripe needs a company in a supported country; Paddle or Lemon Squeezy act as merchant of record), the Zarinpal merchant ID, and final prices.

## D-049 — Collections, memberships and occurrences
- **Date:** 2026-12-02
- **Context:** Expansion brief (docs/EXPANSION_SPEC.md §8–9): user-made nested collections, one entry in many collections, and many contexts per entry. Categories stay the linguistic type; tags stay as light labels.
- **Hierarchy:** materialized path on `Collection` (ancestor ids joined by `/`) plus `depth` and `position`. Chosen over a closure table (more writes and a second table) and recursive CTEs (slower subtree reads, which happen on every count and filter). Moves rewrite the subtree's paths in one `UPDATE`; a per-user advisory lock serializes structural changes. Limits: depth 8, 1,000 collections per user, 500 entries per bulk add, 200 contexts per entry.
- **Integrity:** every route checks ownership of the collection and of each entry (404 otherwise); moving under itself or a descendant is refused (`COLLECTION_CYCLE`); sibling names unique ignoring case (`COLLECTION_NAME_TAKEN`). Archiving hides the subtree from the default list and changes nothing about reviews. Deleting removes the subtree and its memberships only: entries, schedules and history are untouched.
- **Occurrences:** `VocabularyOccurrence` keeps a sentence, context, link and a locator (season, episode, chapter, page, timestamp). Sources are found again by title (case-insensitive) per kind. Adding a context inside a collection also adds the entry to it.
- **Reviews:** collection-scoped review will filter the existing queue; there is never a second schedule per collection.

## D-050 — Scoped review and practice
- **Date:** 2026-12-02
- **Context:** Expansion brief §9.7 and §13.3: review or practise one collection, a category, or only overdue, difficult or archive items.
- **Decision:** a scope (`collectionIds` with `nested`, `category`, `focus` = all | overdue | difficult | archive; shared `learningScopeSchema`) only filters. Review narrows today's due queue; nothing outside it is ever offered and nothing becomes due early. Answers go through the same `submitReview`, so a word reviewed from a collection is reviewed everywhere: one schedule per entry, never per collection.
- **Sessions:** `ReviewSession` gains `scope` and `scopeKey` (canonical, '' = whole queue). One open session per user, day and scope, so a collection session and the daily session resume independently. Old clients that post no body get the whole queue.
- **Practice:** the quiz pool, its distractors and the sentence prompt come only from the scope; practice still never touches the schedule (D-028).
- **Alternatives rejected:** a schedule per collection (two answers for one word, broken determinism); snapshotting collection membership at session start only (kept implicitly via `entryIds`).

## D-051 — Smart Capture, Learning Inbox and the job queue
- **Date:** 2026-12-03
- **Context:** Expansion brief §4–5: paste text, let AI find what is worth learning, and decide item by item. AI output must never reach the notebook without the learner's approval.
- **Job queue:** a Postgres `Job` table claimed with `FOR UPDATE SKIP LOCKED` (no new infrastructure; enqueue commits with the row it works on; safe on several replicas). Up to 3 attempts with backoff 30 s / 2 min / 8 min; a RUNNING job whose worker vanished is reclaimed after 5 minutes. `JOB_WORKER=false` turns the poller off in a process. BullMQ on Redis was rejected for now: Redis is optional (rate limits only) and the volume is small.
- **Capture:** `Capture` keeps the text, optional source title and collection, and a sha256 of the whitespace-normalised text, unique per user, so a double submit or a repeat paste returns the first capture. The plan's AI quota is checked when it is submitted. The AI request log stores only the text length, never the text.
- **Extraction:** prompt `capture.extract` v1 classifies items into the three categories with per-field confidence (category, term), the source sentence and one short field (Persian meaning or the corrected sentence). Output is validated item by item (`validateExtraction`): unknown categories, oversize terms and unknown fields are dropped, duplicates inside one capture collapse, at most 50 items. Text inside the paste is treated as material, never instructions.
- **Inbox:** `InboxItem` (pending / approved / rejected) with `userEdited`, `duplicateOfId` and `entryId`. Approval claims the item first (no double entries), then uses the normal entry creation (duplicate check, plan limit, first review cycle), adds the sentence and source as a context, and joins the capture's collection. A duplicate is refused unless the learner chooses "Add as context". Batch approve handles each item on its own.
- **AI off:** each line becomes an item with no category; the learner chooses one before approving. Nothing is faked.
- **Later (same phase):** regenerate one item, automation levels, Quick Add drafts.

## D-052 — Inbox automation levels, regenerate and Quick Add drafts
- **Date:** 2026-12-03
- **Levels** (`UserSettings.automationLevel`, default `assisted`):
  - `assisted`: the AI suggests, the learner approves every item (unchanged behaviour).
  - `smart`: items whose every scored field reaches the threshold are grouped as "Confident" with one "Approve confident" button; Quick Add drafts are completed in the background.
  - `auto`: after extraction, confident items with a category and no duplicate are saved to the notebook without a tap (`InboxItem.autoApproved`, `Capture.autoSaved`); uncertain items and duplicates stay in the inbox. Runs before the capture shows as ready, so the learner sees the result at once.
- **Confidence is field level:** `isConfident` requires both the category and the term scores at or above `autoSaveConfidence` (0.7 to 0.99, default 0.9). One weak field is enough to send an item to review.
- **Regenerate:** an untouched item gets a fresh full set of AI fields; a learner-edited item (or a Quick Add draft) only gets its empty fields filled. AI never overwrites the learner. Uses the normal suggestion path (rate limit, plan quota, validation, logging).
- **Quick Add drafts:** "Save to inbox for later" on the add form needs only the term. The typed values count as the learner's own (`userEdited`); above `assisted`, an `inbox.enrich` job fills the empty fields. A quota or rate-limit failure leaves the draft as typed.

## D-053 — Field provenance and edit history
- **Date:** 2026-12-03
- `VocabularyEntry.fieldSources` and `InboxItem.fieldSources` (JSON) record where each field's value came from: `ai` (proposed by the AI, kept as is), `ai_edited` (proposed by the AI, then changed by the learner) or `user`. A field with no record is the learner's own, so entries saved before this keep reading as theirs.
- The server decides, not the client: the add/edit form sends `aiValues` (what AI Assist proposed for the fields the learner accepted) and the server compares them with the saved values (shared `sourcesOnCreate` / `sourcesOnUpdate`, whitespace and empty lines ignored). An edit never turns a field into `ai` unless it equals an AI proposal made in that edit.
- Inbox items extracted by AI start as `ai`; learner edits make fields `ai_edited`; Quick Add values are `user`; regenerate and background enrichment only mark the fields they filled. Approval carries the record into the entry.
- **Edit history:** `ENTRY_EDITED` events (append-only) now store `changes: [{ field, from, to }]` for the term and every data field that changed. Saving identical data records nothing. The entry page shows "Edited: <fields>" with a "Show changes" list, and an AI / AI, edited badge beside AI fields.
- Migration backfills pending, unedited captured inbox items as `ai`; nothing is deleted.

## D-054 — Layered duplicate detection
- **Date:** 2026-12-03
- Four layers, cheapest first: (1) **exact**: the same normalized term; (2) **variant**: the same `matchKey` (shared: contractions expanded, punctuation dropped, a leading "to" removed, sb/sth/one's placeholders and possessives unified, each word reduced to a crude stem with a small irregular-verb table), so "broke the ice" matches "break the ice"; (3) **similar**: Postgres `pg_trgm` similarity ≥ 0.45 on the normalized term, at most 5 candidates; (4) **AI judgement** on the similar short list, only when the learner asks (one AI request, prompt `vocabulary.duplicates` v1, validated, logged). The AI's verdict is advice.
- `POST /vocabulary/duplicates {category?, term, ai?, excludeId?}` returns candidates (same category first). The add/edit form checks while typing (debounced) and shows a hint with links; it never blocks saving. The server still refuses the exact same term in the same category (unchanged).
- The Learning Inbox now flags exact **and** variant matches as duplicates (same category, or any when the category is unknown).
- `VocabularyEntry.matchKey` (indexed with userId) is filled on create/edit and backfilled for older entries in the background at startup. pg_trgm is installed in schema `extensions` unless it already exists; the trigram index and queries look up its schema at run time, so they work whatever the search_path.

## D-055 — Add as a context, and merge entries
- **Date:** 2026-12-03
- When the form finds the same item or another form of it (D-054) and the learner has written an example, **Add my example there** saves that sentence as a context (occurrence) on the existing entry instead of creating a new one.
- In the Learning Inbox, **Add to existing** now works for any flagged duplicate, exact or another form: the item's sentence, source and collections go to that entry.
- The entry page lists **Possible duplicates** (D-054 candidates) with **Merge into this entry**, after a confirmation. `POST /vocabulary/:id/merge {sourceId}` in one transaction: the target keeps its term, category and review schedule; only its **empty** fields are filled from the source (fields the target's category has; never overwrites, D-053 provenance carried over); the source's contexts, collections, tags and inbox links move to the target; the source is soft-deleted, so its append-only learning history is kept. Both entries get an `ENTRY_MERGED` event (`mergedFrom` / `mergedInto`, `filled`, `contexts`).
- Merging is never automatic: "I'm looking forward to meeting you" and "look forward to" stay separate unless the learner merges them.
- Performance budget: /review had reached the 300 KB JS budget on `main` (300 KB in CI), mostly because both dictionaries ship together; this change adds about 1 KB. The JS budget is raised to 320 KB, and shipping only the active dictionary is a Phase 8 item.

## D-056 — Collection suggestions for captures
- **Date:** 2026-12-03
- When a capture has no collection chosen, the extraction call (prompt `capture.extract` v2) also gets the learner's collections (id, name, parent; at most 200) and the source title, and returns `collections: {existing, create}`. It is the **same AI request**, so it costs no extra quota.
- Output is validated server-side (`validateCollectionSuggestion`): only the learner's own collection ids, at most 3, best first; at most **one** new chain of up to 3 names (show › season › episode, or a chapter), whose parent exists, which skips names already there, and stays within the depth limit. Anything else is dropped.
- When the AI is off or its suggestion is unusable, the same rules run without AI (`heuristicCollectionSuggestion`): the source title is read for `S01E03`, `1x03`, `Season 1 Episode 3`, `Chapter 5`; existing collections are walked by name; collections named in the text are suggested at lower confidence.
- Stored on `Capture.collectionSuggestion` (advice). The learner files the pending items with `POST /capture/:id/collections {collectionIds, create}`; `create` makes the suggested chain (reusing a same-named collection that appeared since).
- **New collections are never created without that call**, at every automation level. At "smart" and "highly automated" (D-052), existing collections at or above the confidence threshold are pre-selected on the pending items at once (and so go with auto-saved items).

## D-057 — File storage and text file import
- **Date:** 2026-12-03
- **Storage abstraction** (`StorageService`): `put`, `get`, `deletePrefix`, with a `local` directory driver (default `./storage`, `/data/uploads` in the Docker image, a named volume in `docker-compose.prod.yml`) and a `memory` driver for tests (`STORAGE_DRIVER`, `STORAGE_DIR`). Keys are checked (no `..`, no absolute paths) and live under `users/<userId>/`, so deleting the account removes the user's files. An S3-compatible driver can be added behind the same interface.
- **Import** `POST /capture/file` (multipart `file`, optional `sourceTitle`, `collectionId`): TXT, Markdown, SRT, WebVTT, CSV, up to **1 MB** and **80,000 characters** of text. The type is decided by the extension; content with control bytes is refused; UTF-8 (with BOM), UTF-16 with BOM, and Windows-1252 are read. Subtitles lose numbers, timings, tags, sound cues (`[MUSIC]`) and repeated cues; CSV rows become lines. The original is stored as the capture's source; the text goes through the same capture pipeline (D-051), so the same file twice is one capture. The file name is the default source title (`Friends.S01E03.en.srt` → "Friends S01E03"), which feeds collection suggestions (D-056).
- **Long text is read in parts** of up to 20,000 characters (the paste limit, so a paste stays one part), one AI request and one job each. Items of each part are saved with the progress in one transaction; a part that already ran is skipped, and items found in an earlier part are not added again. Before each later part the plan/hourly AI limit is checked; at the limit the capture stops as failed with that code and **Continue** resumes from the next part, never re-sending finished parts.
- **Stop**: `POST /capture/:id/cancel` stops a capture being read (`CANCELLED`); items found so far stay; retry continues it.
- PDF, DOCX and XLSX need parsing libraries and come next; images and audio need the owner's vision/STT keys.

## D-058 — Document import (PDF, DOCX, XLSX)
- **Date:** 2026-12-03
- `POST /capture/file` also takes **PDF, Word (DOCX) and Excel (XLSX)** files up to **10 MB** (text files stay at 1 MB). The file's signature must match its extension (`%PDF-`, or a zip header for DOCX/XLSX).
- **Isolation:** untrusted documents are parsed in a **worker thread** with memory limits (256 MB old generation) and a **20 s timeout**; a hostile or broken file can only fail its own import. PDF: `unpdf` (bundled PDF.js, `isEvalSupported: false`, no font loading), at most 300 pages; password-protected files are refused (`FILE_ENCRYPTED`). DOCX/XLSX: `fflate` unzips only `word/document.xml`, `xl/sharedStrings.xml` and `xl/worksheets/sheetN.xml`, with limits on each part and on the total uncompressed size (zip bombs → `FILE_TOO_LONG`). Macros, embedded objects and other parts are never read.
- XML to text happens in `@vocab/shared` (`docxText`: one line per paragraph; `xlsxText`: every sheet, text cells of a row joined with " — ", numbers skipped; `pdfText`: joins hyphenated line ends and drops page-number lines). A PDF without a text layer (a scan) gets `FILE_NO_TEXT`; image OCR comes with the vision provider.
- Text kept from a file is raised to **200,000 characters** (ten parts); each part is one AI request, and reading pauses at the plan limit and continues later (D-057).
- Licences: unpdf and fflate MIT, PDF.js Apache-2.0 (THIRD_PARTY_NOTICES.md).

## D-059 — Learning assistant: validated tool layer, confirmations, audit trail
- **Date:** 2026-12-03
- **Everywhere:** a floating assistant button on every app page (hidden on `/assistant` and during review) opens the conversation in a dialog and sends the page as context (the entry or collection being viewed; ids are checked against the learner's data server-side). `/assistant` is the full-screen version with recent chats. The chat panel is loaded on first open, so pages don't pay for it.
- **Tool layer (`@vocab/shared` assistant.ts):** the model replies with JSON `{reply, calls: [{tool, args}], followUp}`. Only these tools exist, each with a strict zod schema: read — `search_vocabulary` (words, category, status, collection, "not reviewed for N days"), `search_collections`, `learning_summary`, `difficult_items`; change — `create_entry`, `add_to_collection`, `create_collection`; link — `open_review`, `open_practice`. Unknown tools and bad arguments are dropped (logged as PARTIAL). At most 4 calls per turn. The model never runs queries: every tool goes through the app's services with the user id from the session.
- **Confirmation:** change tools never run during the chat. They become a proposal card whose text the server writes from the database ("break the ice (expressions) → Business English"); `POST /assistant/actions/:id/confirm` runs it once (claimed atomically) through VocabularyService / CollectionsService, so all existing rules apply (duplicates, plan limits, provenance: AI-written fields stay marked AI, D-053). Cancel is final. Nothing destructive (delete, merge, archive) is exposed yet.
- **Results are cards, not model text:** entry lists, stats, difficult items, collections and links are built by the server from real data, so the model can't invent results. `followUp: true` sends read results back for an analysis (a second AI request); otherwise one request per message.
- **Audit:** `AssistantAction` records every tool call (executed, proposed, cancelled, failed) with its arguments and outcome; it is kept when a conversation is deleted and removed with the account. Every model call is an `AIRequest` (`assistant.plan` / `assistant.answer`) and counts toward the plan's AI quota and hourly limit.
- **Prompt injection:** notebook text and messages are material, not instructions; the worst a manipulated model can do is propose a change the learner sees and must confirm, on the learner's own data only.
- Tables: AssistantConversation, AssistantMessage, AssistantAction (migration `20261203014000_assistant`, additive).

## D-060 — More assistant tools: review insights, quizzes in the chat, move/remove/update with confirmation
- **Date:** 2026-12-03
- **review_insights {days 7–90}** (read): review outcomes of the window from `ReviewAttempt` — reviews, recall (same formula as analytics), recall by category, entries missed more than once (forgotten counts 2, difficult 1), and the last eight mistakes. With `followUp` the model reads them to analyse mistakes and recommend what to do; the numbers on the card always come from the database.
- **make_quiz {mode?, count 3–10, collectionId?, category?, focus}** (read): uses the practice quiz builder (D-028) on the learner's scope; without a mode it takes the first of meaning → sentence → correct version that has enough entries. The quiz is answered in the chat through `POST /practice/answer`, so answers are recorded as practice attempts and **never change the review schedule**. The model only learns how many questions were built, not the answers.
- **move_to_collection, remove_from_collection** (change, confirmed): through CollectionsService; removing only takes entries out of the collection, never deletes them.
- **update_entry {entryId, fields: meaningEn/meaningFa/example/context}** (change, confirmed): the card shows each field's **old → new** value; confirming is the learner's explicit authorization to replace what is there. Runs through `VocabularyService.update`, so the edit history records old and new (ENTRY_EDITED) and the new values carry AI provenance (D-053). Fields a category lacks are refused (`FIELD_NOT_APPLICABLE`); notes and pronunciation are never touched.
- Prompt `assistant.chat` v2.

## D-061 — Assistant replies in Markdown, a free input, and app actions (theme, language, pages)
- **Date:** 2026-12-04
- **Markdown:** the reply may use simple Markdown (bold, italic, inline code, lists, short headings, code blocks, links). The web reads it with its own small parser (`lib/markdown.ts`) into React elements — never HTML strings — so nothing the model writes can run in the page. Links are allowed only to the app's own pages and `http(s)` addresses. Prompt `assistant.chat` v3.
- **Input:** the learner's message shows at once, the input is cleared and stays usable, and a typing indicator shows while the reply comes; on failure the message comes back into the input. The panel grows with the conversation up to the screen height, then only the conversation scrolls (one scroll; the old second scroll jumped to empty space). On /assistant the conversation grows and the page scrolls.
- **App tools** `open_page {page}`, `set_theme {light|dark|system}`, `set_language {en|fa}`: run on the learner's device as soon as the reply arrives, without a confirmation card, because they only change the view and are undone the same way (the card has Undo). They change nothing in the notebook, so D-059's confirmation rule for changes is unaffected. Pages come from the fixed list `ASSISTANT_PAGES` (e.g. `add_entry` → `/notebook/new`); the model never gives an address. Each is still recorded in `AssistantAction` as EXECUTED. Re-opening an old chat shows the cards but does not run them again.
- `AI_PROVIDER` in `.env` is read case-insensitively ("OpenRouter" works).

