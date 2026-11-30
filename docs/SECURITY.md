# Security overview and checklist

Where each control lives and what to check before and after a deploy. Decisions are referenced by number (see DECISIONS.md).

## Controls in place

| Area | Control | Ref |
| --- | --- | --- |
| Passwords | Argon2id (OWASP baseline), 10–128 characters, equal-time login, one generic error | D-013 |
| Sessions | 15-minute JWT access token held in memory; rotating opaque refresh token in an `HttpOnly; SameSite=Strict` cookie scoped to `/api/v1/auth`; Origin check; reuse detection with a short grace window | D-012, D-023 |
| Recovery | Single-use hashed verification and reset tokens (24 h / 1 h). A reset ends every session. | D-013 |
| Authorisation | Every query is scoped by `userId`; cross-user access returns 404. Covered by integration tests. | — |
| Validation | Zod on every body and query (strict objects); shared schemas for API, forms and AI output | D-001, D-024 |
| Rate limits | Global 300/min and auth 10/min per client IP (in-memory per instance); AI is limited per user per hour, counted in the DB | D-015, D-024 |
| Transport and headers | Helmet on the API. Web sends a CSP (same-origin only, no frames, no objects, no external scripts), `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy. TLS is terminated at the reverse proxy. | D-019, D-031 |
| Secrets | Zod-validated env. Production refuses mock AI, console email, missing Redis, and short or reused JWT secrets. Values are never printed. `.env*` files are git- and docker-ignored. | D-010, D-030 |
| Data | Learning history is append-only (DB triggers). Account deletion is immediate and cascades. The service worker never caches user data. | D-005, D-014, D-022 |
| AI | Suggestions are preview-only, never auto-saved; output is schema-validated; requests are logged without secrets; AI can be turned off | D-024, D-029, D-030 |
| Push | Same-origin click targets only; dead subscriptions are revoked | D-026 |
| Containers | Non-root `node` user, slim images, health checks | D-030 |
| Rate-limit storage | Counters in Redis when `REDIS_URL` is set, shared by all API instances; falls back to per-instance memory (still limiting) and alerts if Redis is down | D-036 |
| Alerts and uptime | Optional webhook alerts for 5xx, unhandled rejections, reminder and backup failures (throttled, no learner data); `/readyz` for external uptime checks | D-035 |
| Backups | Nightly verified dumps with retention; restore script refuses to overwrite live data without `CONFIRM=yes` | D-034 |
| Logging | JSON lines in production with request ids. The path only, never query strings, tokens, passwords or learner content. Errors return the request id to the client for support. | D-031 |

## Before going live

- [ ] `.env.production` filled in. JWT secrets are 32+ random characters and different. `WEB_ORIGIN` is the exact https URL.
- [ ] HTTPS reverse proxy in front of web with HSTS (`Strict-Transport-Security: max-age=31536000`). Caddy adds it by default.
- [ ] `TRUST_PROXY_HOPS` matches the number of proxies that append `X-Forwarded-For`.
- [ ] Postgres and Redis not exposed publicly (the compose file publishes only web).
- [ ] SMTP credentials scoped to sending only. SPF/DKIM set for the sender domain.
- [ ] Backups land in `BACKUP_DIR` (check `docker compose logs backup` the next morning), are copied off the server, and one restore drill is done (docs/DEPLOYMENT.md).
- [ ] If using real AI: a spending limit set at the provider, and `AI_RATE_LIMIT_PER_HOUR` reviewed. Free OpenRouter models may log prompts. Prompts carry no account data (no email or name), but mention this in the privacy policy.
- [ ] `ALERT_WEBHOOK_URL` set and tested (stop the api briefly: the uptime monitor should alert on `/readyz`).
- [ ] `pnpm audit --prod` reviewed (CI enforces it; accepted advisories and reasons are in D-040).

## Known limitations and planned work

- **Rate limits are per instance** (in-memory). Running more than one API replica multiplies the effective limit. Move throttler storage to Redis before scaling out.
- **CSP allows inline scripts** (`'unsafe-inline'`), because Next.js inlines its bootstrap into statically rendered pages. A nonce-based CSP would need every page rendered per request; revisit if third-party content is ever added.
- **No 2FA yet.**
- **Account deletion has no grace period or export** (open question for the product owner).

## Reporting a problem

Error messages shown to users include a request id. Search the API logs for it (`"requestId":"…"`) to find the matching server-side entry.
