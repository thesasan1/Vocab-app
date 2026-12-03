# Database Design

Schema: `apps/api/prisma/schema.prisma`. Migrations: `apps/api/prisma/migrations`.

| Area | Tables |
| --- | --- |
| Users | User, UserSettings, Session (refresh tokens), AuthToken (verification/reset) |
| Vocabulary | VocabularyCategory, VocabularyEntry (term + JSONB data), Tag, EntryTag |
| Learning | LearningCycle (active + archive), ReviewSchedule (one pending per entry), ReviewAttempt (append-only), ReviewSession (with `scope`/`scopeKey`, D-050), EntryEvent (append-only timeline), IdempotencyKey |
| Practice | PracticeSession, PracticeAnswer |
| AI | AIPromptVersion, AIRequest (usage, cost, latency) |
| Collections (D-049) | Collection (materialized `path`, `depth`, `position`, `archivedAt`), CollectionEntry (many-to-many), VocabularySource, VocabularyOccurrence (sentence, context, `locator` JSON, url) |
| Billing (D-048) | Subscription (`trialEndsAt`, `proUntil`) |
| Notifications | NotificationPreference (per type and channel, D-043), PushSubscription, Notification (dedupe key), NotificationLog; `UserSettings.reminderDays` |

Rules:
- `timestamptz` for instants; `date` for calendar due dates in the user's timezone.
- Archive = `LearningCycle.kind = ARCHIVE`; multiple archive cycles per entry via `(entryId, kind, sequence)`.
- Append-only enforced by triggers (migration `20261129000100_append_only_history`).
- Duplicate protection: unique idempotency key per user; unique `(cycleId, stage, kind, dueOn)` per attempt; unique schedule per entry.
- Collections: `path` is the ancestor ids joined by `/`; a subtree is `path = p OR path LIKE 'p/%'` (index with `text_pattern_ops`). Sibling names are unique per parent ignoring case (expression index `Collection_sibling_name_key`). Deleting a collection cascades to sub-collections and memberships, never to entries; an occurrence's collection becomes null.
- Indexes for queue (`ReviewSchedule(userId, dueOn)`), history (`EntryEvent(entryId, occurredAt)`), search (`VocabularyEntry(userId, termNormalized)`).

## Capture and Learning Inbox (D-051)
- `Job`: background work queue (type, payload, status QUEUED/RUNNING/DONE/FAILED, attempts, runAfter, lock). Claimed with `FOR UPDATE SKIP LOCKED`.
- `Capture`: pasted text with source title, collection, status PROCESSING/READY/FAILED, `manual` when AI was off; unique (userId, contentHash).
- `InboxItem`: a candidate entry (category may be null), data, sentence, per-field confidence, `userEdited`, `collectionIds`, `duplicateOfId`, `entryId`, status PENDING/APPROVED/REJECTED.
- D-057: `Capture.kind` `file` with `fileName`, `fileFormat`, `fileSize`, `storageKey` (original in file storage under `users/<userId>/`), `chunkCount`/`chunksDone` (progress of a text read in parts), status `CANCELLED`. Capture items keep the capture's `createdAt` and use positions `part*1000+n`.
- D-052: `UserSettings.automationLevel` (ASSISTED/SMART/AUTO) and `autoSaveConfidence`; `Capture.autoSaved`; `InboxItem.source` (capture/quick_add) and `autoApproved`.
- D-053: `VocabularyEntry.fieldSources`, `InboxItem.fieldSources` (field → ai | ai_edited | user); `ENTRY_EDITED.data.changes` holds `{ field, from, to }`.
- D-054: `VocabularyEntry.matchKey` (+ index `userId, matchKey`); raw GIN index `VocabularyEntry_termNormalized_trgm_idx` (pg_trgm, schema looked up at run time). `prisma migrate diff` will try to drop it: strip that line.

### Merging entries (D-055)
A merge moves `VocabularyOccurrence`, `CollectionEntry`, `EntryTag` and `InboxItem` links from the source entry to the target, fills only the target's empty fields, soft-deletes the source (its `EntryEvent`/`ReviewAttempt` history stays), and writes `ENTRY_MERGED` events on both. Migration `20261203011000_entry_merge` adds the enum value only.

## Learning assistant (D-059)
- `AssistantConversation` (userId, title) → `AssistantMessage` (role USER/ASSISTANT, content, `cards` JSON built by the server, `context` JSON of the page).
- `AssistantAction`: audit trail of every tool call (tool, args, status PROPOSED/EXECUTED/CANCELLED/FAILED, server-written summary, result, error). `conversationId`/`messageId` become NULL when a conversation is deleted; rows go with the account.
- Migration `20261203014000_assistant` (additive).
