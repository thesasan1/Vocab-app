# Vocab App

An AI-powered vocabulary learning and retention platform (PWA). Users collect English expressions, phrasal verbs and common mistakes, let AI fill in the details, and retain them through active spaced repetition, mastery confirmation and long-term archive reviews with a permanent learning history.

The master specification is [AGENTS.md](AGENTS.md). Current progress is in [PROJECT_STATUS.md](PROJECT_STATUS.md) and [ROADMAP.md](ROADMAP.md).

## Repository layout

```
apps/
  api/                 NestJS REST API, Prisma schema and migrations
  web/                 Next.js PWA (not started yet, Phase 1.4)
packages/
  learning-engine/     Pure, fully unit-tested spaced repetition + archive engine
  shared/              Zod schemas shared by API and web (categories, AI validation)
docs/                  Architecture, database and learning-engine documentation
```

## Requirements

- Node.js 22 (`.nvmrc`), pnpm 10
- Docker (for PostgreSQL 16 and Redis 7) or your own instances

## Getting started

```bash
pnpm install
docker compose up -d                       # PostgreSQL + Redis
cp apps/api/.env.example apps/api/.env     # then set real secrets
pnpm --filter @vocab/learning-engine build
pnpm --filter @vocab/shared build
cd apps/api
npx prisma migrate deploy                  # apply migrations
pnpm build && pnpm start                   # http://localhost:4000, Swagger at /api/docs
```

## Testing

```bash
pnpm test        # all packages
pnpm typecheck   # all packages
```

| Layer | Tool |
| --- | --- |
| Domain unit tests (learning engine, shared schemas) | Vitest |
| API unit + HTTP integration tests | Jest + @nestjs/testing + Supertest |
| Database integration tests | Jest against real PostgreSQL: `TEST_DATABASE_URL=... pnpm --filter @vocab/api test:integration` (isolated schema per run) |
| End-to-end (web) | Playwright (planned, Phase 1.4+) |

## Environment variables

See [`apps/api/.env.example`](apps/api/.env.example). Configuration is validated at startup; the API refuses to boot with missing or weak secrets, and production refuses mock AI/console email.

## Deployment

Not yet defined (Phase 10). The API is a stateless Node process plus PostgreSQL and Redis.
