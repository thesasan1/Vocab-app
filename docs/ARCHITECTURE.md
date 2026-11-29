# Architecture

```
 Browser (Next.js PWA, service worker) ──HTTPS/JSON──► NestJS API ──► PostgreSQL (Prisma)
                                                         │ ├──► Redis + BullMQ workers (notifications, scheduled jobs)
                                                         │ ├──► AI provider adapters (mock | OpenAI | …)
                                                         │ └──► Push (Web Push/VAPID) and Email adapters
                                                         └── @vocab/learning-engine (pure domain) + @vocab/shared (Zod)
```

- **API-first.** All business rules run in the API; the web app is a client. Future Expo apps reuse the same REST API.
- **Domain core.** Scheduling decisions come only from `@vocab/learning-engine`. Services load state, call the engine, and persist the transition atomically.
- **Ownership.** Every user-owned table has `userId`; repository queries always filter by the authenticated user's id (Phase 2 adds a guard and helpers).
- **Validation.** Request bodies and AI output are parsed with the same Zod schemas from `@vocab/shared`.
- **Modules (planned).** Auth, Users, Settings, Vocabulary, Categories, Tags, Learning, Review, Archive, Practice, AIAssistant, Analytics, Notifications, Push, Email, Scheduler, Health.
- **Errors.** `{ error: { code, message, details? } }` for every failure; engine errors map to 409/422.
