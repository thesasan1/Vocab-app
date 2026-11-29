# Changelog

All notable changes to this project are documented here.

## [Unreleased]

### Added — 2026-11-29 (Phase 0 / Phase 1 foundation)
- pnpm monorepo: `apps/api`, `packages/learning-engine`, `packages/shared`.
- `@vocab/learning-engine`: timezone-aware calendar scheduling, active Day 1/3/7/14/30 cycles, Difficult reinforcement, Forgotten recovery cycles, mastery confirmation, archive 7d/1m/3m/6m retention cycles, archive reactivation, daily review queue with spec priority ordering. 32 unit tests.
- `@vocab/shared`: category schemas (Expressions & Collocations, Phrasal Verbs, Common Mistakes), tag rules, AI output validation and no-overwrite merge. 8 unit tests.
- `apps/api`: NestJS foundation with validated environment config, Prisma service, health endpoints, consistent error envelope, Helmet, CORS, Swagger. 8 tests.
- Full Prisma schema for users, vocabulary, cycles, schedules, attempts, event history, practice, AI, notifications; initial migration plus database-level append-only triggers on review history. Verified against PostgreSQL 16.
- Project documentation: PROJECT_STATUS, ROADMAP, DECISIONS, architecture, database and learning-engine docs.
