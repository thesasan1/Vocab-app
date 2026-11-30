# Database Design

Schema: `apps/api/prisma/schema.prisma`. Migrations: `apps/api/prisma/migrations`.

| Area | Tables |
| --- | --- |
| Users | User, UserSettings, Session (refresh tokens), AuthToken (verification/reset) |
| Vocabulary | VocabularyCategory, VocabularyEntry (term + JSONB data), Tag, EntryTag |
| Learning | LearningCycle (active + archive), ReviewSchedule (one pending per entry), ReviewAttempt (append-only), ReviewSession, EntryEvent (append-only timeline), IdempotencyKey |
| Practice | PracticeSession, PracticeAnswer |
| AI | AIPromptVersion, AIRequest (usage, cost, latency) |
| Notifications | NotificationPreference (per type and channel, D-043), PushSubscription, Notification (dedupe key), NotificationLog; `UserSettings.reminderDays` |

Rules:
- `timestamptz` for instants; `date` for calendar due dates in the user's timezone.
- Archive = `LearningCycle.kind = ARCHIVE`; multiple archive cycles per entry via `(entryId, kind, sequence)`.
- Append-only enforced by triggers (migration `20261129000100_append_only_history`).
- Duplicate protection: unique idempotency key per user; unique `(cycleId, stage, kind, dueOn)` per attempt; unique schedule per entry.
- Indexes for queue (`ReviewSchedule(userId, dueOn)`), history (`EntryEvent(entryId, occurredAt)`), search (`VocabularyEntry(userId, termNormalized)`).
