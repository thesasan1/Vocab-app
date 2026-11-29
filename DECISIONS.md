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
