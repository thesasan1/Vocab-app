# Deploying Vocab

The production stack is four containers: **postgres**, **redis**, **api** (NestJS) and **web** (Next.js). The browser only ever talks to **web**, which proxies `/api/v1/*` to **api** (D-019).

## 1. Prepare secrets

```bash
cp .env.production.example .env.production
openssl rand -base64 48   # run twice: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (must differ)
```

Fill in `.env.production` (never commit it):

| Variable | Required | Notes |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | yes | Long and random |
| `WEB_ORIGIN` | yes | The public https URL, e.g. `https://vocab.example.com`. Used for Origin checks and email links. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes | 32+ characters each, and different from each other |
| `EMAIL_PROVIDER=smtp`, `SMTP_URL`, `EMAIL_FROM` | yes | e.g. `smtp://user:pass@smtp.example.com:587`. Sign-up still works if mail is down; users can resend the verification email. |
| `AI_PROVIDER` | yes | `openai` (with `OPENAI_API_KEY`, `AI_MODEL`) or `none` to turn the assistant off. `mock` is refused in production. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional | Web Push. Generate with `npx web-push generate-vapid-keys`. Without them, in-app reminders still work. |
| `AI_RATE_LIMIT_PER_HOUR`, `RATE_LIMIT_PER_MINUTE`, `AUTH_RATE_LIMIT_PER_MINUTE` | optional | Defaults are 60, 300 and 10 |

## 2. Start

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

- The **api** container applies database migrations on start (`prisma migrate deploy`). Set `RUN_MIGRATIONS=false` if you run several replicas and migrate in a separate release step.
- Health: `GET /healthz` on web, and `GET /health/live` and `/health/ready` on the api container (internal port 4000, not proxied). Both images have Docker `HEALTHCHECK`s.
- The reminder scheduler runs inside the api (`REMINDER_SCHEDULER=true`). It's safe on several replicas (D-025).

## 3. HTTPS and the reverse proxy

Put a TLS-terminating proxy in front of **web** (port 3000). Example `Caddyfile`:

```
vocab.example.com {
  reverse_proxy localhost:3000
}
```

Keep `TRUST_PROXY_HOPS=1` (the default in the compose file) when exactly one proxy appends `X-Forwarded-For` before the web container. Otherwise rate limits key on the wrong IP.

## 4. Backups

- **Database:** nightly logical dumps, kept off the server:
  ```bash
  docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U vocab -Fc vocab > vocab-$(date +%F).dump
  ```
  Restore with `pg_restore --clean --if-exists -d vocab`. Test a restore regularly.
- **Redis** holds no unrecoverable data (it's append-only for convenience).

## 5. Updating

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

Migrations are forward-only and run on start. Take a backup before upgrading.

## Logs

The API writes one JSON object per line in production (`LOG_FORMAT=json`). Every line and every error response carries a `requestId`, so you can find a user's failed request with `docker compose logs api | grep <id>`. See docs/SECURITY.md for what's never logged.

## CI

The `docker` CI job builds both images, starts this stack with throwaway secrets, and checks the health endpoints, the login page, and a sign-up through the web proxy.
