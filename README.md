# Vocab

An AI-assisted vocabulary learning PWA in **English and Persian**. Learners save expressions, phrasal verbs and common mistakes. An optional AI assistant suggests meanings and examples, and nothing is saved until the learner reviews it. Words are kept through spaced repetition, a mastery check, long-term archive reviews and a permanent learning history. It installs on phones as an app, with daily reminders by push or in the app.

- Specification: [AGENTS.md](AGENTS.md)
- Progress: [PROJECT_STATUS.md](PROJECT_STATUS.md), [ROADMAP.md](ROADMAP.md), [CHANGELOG.md](CHANGELOG.md)
- Decisions: [DECISIONS.md](DECISIONS.md)
- Going live: [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

## What's inside

```
apps/
  api/                 NestJS REST API (auth, vocabulary, reviews, AI, notifications, analytics), Prisma schema + migrations
  web/                 Next.js PWA (English LTR and Persian RTL), Playwright E2E tests
packages/
  learning-engine/     Pure, fully unit-tested spaced repetition + archive engine
  shared/              Zod schemas shared by API and web
ops/backup/            Daily pg_dump, verify, prune and restore scripts
docs/                  Architecture, database, learning engine, deployment, security, release checklist
```

| Area | Stack |
| --- | --- |
| Web | Next.js (App Router), React, Tailwind, service worker + Web Push |
| API | NestJS 11 (Express 5), Prisma, PostgreSQL 16, Redis 7 (shared rate limits) |
| AI | OpenRouter (free models) or OpenAI, or off; a deterministic mock in development only |
| Ops | Docker Compose, JSON logs with request ids, webhook alerts, `/readyz`, daily verified backups |

## Run it locally (5 minutes)

Requirements: Node.js 22 (`.nvmrc`), pnpm 10, Docker.

```bash
pnpm install
docker compose up -d                         # PostgreSQL + Redis for development
cp apps/api/.env.example apps/api/.env       # dev defaults: mock AI, emails printed to the console
cp apps/web/.env.example apps/web/.env.local
pnpm --filter @vocab/shared build && pnpm --filter @vocab/learning-engine build
(cd apps/api && npx prisma migrate deploy && pnpm build && pnpm start)   # http://localhost:4000 (Swagger: /api/docs)
pnpm --filter @vocab/web dev                 # http://localhost:3000
```

For real AI, set `OPENROUTER_API_KEY` and the model name (`OPENROUTER_MODEL`) in `apps/api/.env`, then run `pnpm --filter @vocab/api ai:check`.

Sign up at http://localhost:3000. The verification link appears in the API console. Switch the interface between English and فارسی in Settings.

## Tests

```bash
pnpm typecheck && pnpm test                                                    # unit tests, all packages
TEST_DATABASE_URL=postgresql://... pnpm --filter @vocab/api test:integration   # API against real PostgreSQL
E2E_DATABASE_URL=postgresql://... pnpm --filter @vocab/web test:e2e            # Playwright, desktop + mobile
```

CI (`.github/workflows/ci.yml`) runs all of these on every pull request. It also builds the production images, boots the stack, and runs a backup and restore drill.

## Deploy

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (one `docker compose` command behind any HTTPS reverse proxy), then work through [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md). Configuration is validated at startup. Production refuses weak secrets, mock AI and console email.
