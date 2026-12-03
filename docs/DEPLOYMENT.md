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
| `AI_PROVIDER` | yes | `openrouter` (with `OPENROUTER_API_KEY`; `OPENROUTER_MODEL` defaults to the free router `openrouter/free`), `openai` (with `OPENAI_API_KEY`, `AI_MODEL`), or `none` to turn the assistant off. `mock` is refused in production. With free OpenRouter models, allow free endpoints in your OpenRouter privacy settings, or requests fail with "no endpoints". Setting only `OPENROUTER_API_KEY` and the model is enough: the provider becomes `openrouter` by itself, and an OpenRouter id (with a `/`) written in `AI_MODEL` is used too. The API logs which AI it uses at startup; `docker compose -f docker-compose.prod.yml --env-file .env.production exec api node dist/src/ai/check.js` sends one test request and explains any failure. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional | Web Push. Generate with `npx web-push generate-vapid-keys`. Without them, in-app reminders still work. |
| `GEO_COUNTRY_HEADER` | optional | Header with the visitor's country from your edge proxy (default `cf-ipcountry`, set by Cloudflare). Without it the client IP is looked up offline; set `TRUST_PROXY_HOPS` so the real IP is seen |
| `AI_RATE_LIMIT_PER_HOUR`, `RATE_LIMIT_PER_MINUTE`, `AUTH_RATE_LIMIT_PER_MINUTE` | optional | Defaults are 60, 300 and 10 |

## 2. Start

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

- The **api** container applies database migrations on start (`prisma migrate deploy`). Set `RUN_MIGRATIONS=false` if you run several replicas and migrate in a separate release step.
- Health: `GET /healthz` on web, and `GET /health/live` and `/health/ready` on the api container (internal port 4000, not proxied). Both images have Docker `HEALTHCHECK`s.
- The reminder scheduler runs inside the api (`REMINDER_SCHEDULER=true`). It's safe on several replicas (D-025).
- Uploaded files (D-057) are written to `STORAGE_DIR` (`/data/uploads` in the image; the `uploads` volume in `docker-compose.prod.yml`). With several api replicas, mount the same shared volume on all of them. Back it up together with the database.
- The background job worker (capture extraction) also runs inside the api (`JOB_WORKER=true`). Jobs live in Postgres and are claimed with SKIP LOCKED, so any number of replicas is safe (D-051).

## 3. HTTPS and the reverse proxy

Put a TLS-terminating proxy in front of **web** (port 3000). Example `Caddyfile`:

```
vocab.example.com {
  reverse_proxy localhost:3000
}
```

Keep `TRUST_PROXY_HOPS=1` (the default in the compose file) when exactly one proxy appends `X-Forwarded-For` before the web container. Otherwise rate limits key on the wrong IP.

## 4. Backups

The **backup** service makes a verified `pg_dump` every day at `BACKUP_AT` (UTC, default 02:30) into `BACKUP_DIR` (default `./backups` next to the compose file). It keeps `BACKUP_KEEP_DAYS` days (default 14), and the newest backup is never deleted. Each run logs a JSON line (`docker compose logs backup`). A dump that `pg_restore` can't read is discarded and logged as an error.

- **Run one now:** `docker compose -f docker-compose.prod.yml exec backup sh /ops/backup.sh`
- **Copy backups off the server.** A backup on the same disk doesn't survive losing the disk. For example, a nightly `rclone sync ./backups remote:vocab-backups` or your host's snapshot feature.
- **Restore drill (safe, do it monthly):** restore into a scratch database and look around.
  ```bash
  docker compose -f docker-compose.prod.yml exec -e TARGET_DB=vocab_check backup sh /ops/restore.sh /backups/<file>.dump
  docker compose -f docker-compose.prod.yml exec backup psql -d vocab_check -c 'SELECT count(*) FROM "User";'
  ```
- **Real restore** (replaces live data):
  1. Stop the api (`docker compose ... stop api`).
  2. Run `docker compose ... exec -e CONFIRM=yes backup sh /ops/restore.sh /backups/<file>.dump`.
  3. Start the api again.
- **Redis** holds no unrecoverable data.

CI runs a backup, restores it into a scratch database, checks the data, checks that a live restore is refused without `CONFIRM=yes`, and checks retention.

## 5. Updating

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

Migrations are forward-only and run on start. Take a backup before upgrading.

## Alerts and uptime

- **Alerts:** set `ALERT_WEBHOOK_URL` to a Slack or Discord *incoming webhook* URL. The API posts there on unexpected server errors (500s), on unhandled promise rejections, and on failed reminder runs; the backup service posts when a backup fails. Each kind of alert is sent at most once every 10 minutes per instance. Messages contain the error class, the path and the request id, never learner data. `ALERT_ENV_NAME` labels them (e.g. `production`).
- **Uptime:** point an external monitor (UptimeRobot, Better Stack, Healthchecks.io…) at `https://your-domain/readyz` every 1–5 minutes. It returns 200 only when the web app, the API and the database all respond, and 503 otherwise. `/healthz` checks the web container alone.

## Logs

The API writes one JSON object per line in production (`LOG_FORMAT=json`). Every line and every error response carries a `requestId`, so you can find a user's failed request with `docker compose logs api | grep <id>`. See docs/SECURITY.md for what's never logged.

## CI

The `docker` CI job builds both images, starts this stack with throwaway secrets, and checks the health endpoints, the login page, and a sign-up through the web proxy.
