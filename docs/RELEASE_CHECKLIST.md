# v1.0 release checklist

Work top to bottom. Items marked **(owner)** need the product owner's decision or account. Everything else is already built and tested in CI.

## A. Decisions and accounts (owner)
- [ ] **Server and domain:** a Linux host with Docker, a domain, and DNS pointing at it.
- [ ] **Email (SMTP):** an account for verification and password-reset mail (`SMTP_URL`, `EMAIL_FROM`). Set SPF/DKIM for the sending domain.
- [ ] **AI:** `AI_PROVIDER=openrouter` with `OPENROUTER_API_KEY` (free models by default; if you add credits, set a limit on the key), or `AI_PROVIDER=openai` with a key, model and monthly cap, **or** `AI_PROVIDER=none`, which hides the assistant. With free models, the OpenRouter privacy setting must allow free endpoints, which may log prompts. Prompts contain the word, its category and, in practice, the learner's sentence, never the email or name.
- [ ] **Push:** VAPID keys (`npx web-push generate-vapid-keys`) and `VAPID_SUBJECT` (a `mailto:` you read).
- [ ] **Privacy policy and terms:** review the drafted text at `/privacy` and `/terms` (both languages; source in `legal` in `apps/web/src/lib/i18n/en.ts` and `fa.ts`). Then set `LEGAL_CONTACT` and `LEGAL_DRAFT = false` in `apps/web/src/lib/legal.ts`.
- [ ] **Account deletion:** immediate deletion (current), or a grace period and data export first.
- [ ] **Alerts:** a Slack or Discord incoming webhook for `ALERT_WEBHOOK_URL`.
- [ ] **Off-site backups:** where daily dumps are copied, e.g. object storage with `rclone`. See DEPLOYMENT §4.

## B. Deploy
- [ ] `.env.production` filled from `.env.production.example`, two different 48-byte JWT secrets, `WEB_ORIGIN=https://your-domain`.
- [ ] `docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait` is healthy.
- [ ] HTTPS reverse proxy in front of `web` only (DEPLOYMENT §3). The API port is not exposed publicly.
- [ ] `curl -fsS https://your-domain/readyz` returns `{"status":"ok"}`.
- [ ] An uptime monitor watches `/readyz` every 1–5 minutes and alerts you.
- [ ] `BACKUP_ON_START=true` once: a `.dump` appears in `BACKUP_DIR`. Then do a scratch restore (`TARGET_DB=vocab_restore_test`).

## C. Smoke test on real devices (about 20 minutes)
Do this in **both** languages, on a phone and a desktop.
- [ ] Sign up, receive the verification email in the chosen language, verify, sign in.
- [ ] Password reset email arrives and works. Old sessions are signed out.
- [ ] Add a word manually. With AI on, ask the assistant, review its suggestions and save.
- [ ] Do a review session: remembered, difficult, forgot. Pause and resume.
- [ ] Persian: the layout is right-to-left, learner content keeps its own direction, and numbers and dates are localized.
- [ ] Install to the home screen (iPhone: Safari, Share, Add to Home Screen; iOS 16.4 or later is needed for push). Enable push in Settings and receive the reminder at the set time.
- [ ] Analytics shows streak and recall after reviewing.
- [ ] Keyboard only (desktop): Tab through sign-in, add a word and a review. Focus is always visible and in a sensible order. With VoiceOver/TalkBack, buttons and fields announce sensible names.
- [ ] Settings, then "Sign out all other devices"; then delete the (test) account.

## D. Security sign-off
- [ ] Walk through the checklist in [SECURITY.md](SECURITY.md).
- [ ] `pnpm audit --prod` reviewed. No high or critical issues without a written reason.
- [ ] Trigger a test alert, e.g. briefly stop `api`: the uptime monitor fires and `/readyz` returns 503.

## E. Release
- [ ] CI green on `main`.
- [ ] CHANGELOG: move `[Unreleased]` to `[1.0.0] — <date>`.
- [ ] Tag `v1.0.0` on `main` and create the GitHub release from the changelog (owner approves).
- [ ] Note the deployed commit and the first backup's file name in your ops log.
