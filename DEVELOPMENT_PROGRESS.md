# Development progress: expansion programme

Tracks the work in docs/EXPANSION_SPEC.md (the owner's brief of 2026-12-02). PROJECT_STATUS.md stays the overall status page; this file is the phase tracker for the expansion. On every "Continue": re-read AGENTS.md and this file, check the Git state, verify in the code, then pick the next unchecked item.

## Phase 0: repository audit (done 2026-12-02)

### What already exists and is kept
| Brief section | Existing implementation | Reuse |
| --- | --- | --- |
| §8 categories | Three categories (Expressions & Collocations, Phrasal Verbs, Common Mistakes) with per-category Zod data schemas in `packages/shared/src/categories.ts`; Archive is a learning *status*, shown as the Archive view | Kept as the primary linguistic category; collections are separate |
| §11 enrichment | `AiService.suggestEntry`: hybrid fill of empty fields, field-by-field validation, never overwrites filled fields, prompt versions stored (`AIPromptVersion`), every call logged with tokens and cost (`AIRequest`), rate limits | The base of the capture pipeline |
| §19 providers | `AiProvider` abstraction: OpenAI-compatible, OpenRouter (D-039), mock, disabled | Extend with STT and OCR/vision capabilities |
| §10 duplicates | `normalizeTerm` (NFKC, whitespace, case) and an exact duplicate check per category under an advisory lock | Becomes step 1 of layered duplicate detection |
| §13 review | Deterministic engine in `packages/learning-engine`: active cycles, Remembered/Difficult/Forgotten, mastery check, archive cycles, reactivation, recovery | Untouched; collection reviews filter the existing queue |
| §13.4 history | `ReviewAttempt` and `EntryEvent` are append-only (DB triggers); archive, reactivation, recovery and status changes are events | Already satisfies explicit archive history |
| §14 practice | Quiz modes (meaning choice, complete sentence, correct version) and AI sentence feedback; `PracticeAttempt` never changes the schedule (D-028) | Extend with scopes (collection) and new exercise types |
| §15 notifications | Per-minute DB-deduplicated sweep, per type × channel preferences, quiet hours, weekdays, Web Push, in-app center, email (D-025, D-032, D-043) | Add snooze and daily cap later |
| §16 analytics | `/analytics/summary`, `/analytics/activity`, streaks, dashboard | Add collection statistics |
| Tags | Flat per-user tags on entries | Kept; collections are the hierarchy, tags stay lightweight labels |
| Plans | Free/Pro limits and trial (D-048) | AI-heavy capture counts toward the AI limit |
| Assistant | Conversational assistant with a validated tool layer (D-059) | Phase 5 started |

### Gaps and risks
- **No job queue in use.** Redis backs rate limiting only. Long work (files, OCR, audio, URLs) will use a Postgres job table claimed with `FOR UPDATE SKIP LOCKED` by an in-process worker, like the notification sweep: no new infrastructure, survives restarts, idempotent by content hash.
- **No file storage.** Phase 4 needs a storage abstraction (local volume in Docker, S3-compatible optional) with size and type limits.
- **Speech-to-text and OCR need providers.** OpenRouter has no speech API. Plan: an OpenAI-compatible `/audio/transcriptions` provider (OpenAI or Groq Whisper, key from the owner) and OCR through a vision-capable chat model; both disabled cleanly without keys. Browser speech recognition is used only as an optional extra where supported.
- **Share target.** Web Share Target works only for an installed PWA on Chromium (Android/desktop); iOS Safari has no share target. The clipboard and paste remain the fallback.
- **URL capture** must block private addresses (SSRF), follow a limited number of redirects, cap size, and never bypass logins or paywalls.
- **Naming.** "Inbox" today is the notification center (`/notifications`). The new Learning Inbox lives at `/inbox` and is called "Learning Inbox" / «صندوق یادگیری».
- **Field provenance** does not exist yet: AI suggestions are accepted into plain fields. Phase 3 adds per-field provenance (`ai`, `user`, `ai_edited`).

## Phase plan and status
Legend: [x] done, [~] in progress, [ ] pending.

### Phase 1: collections and occurrences
- [x] Hierarchical collections (materialized path, D-049), ownership, cycle prevention, depth and count limits, archive/restore, safe delete (entries kept)
- [x] Many-to-many collection membership, bulk add/remove, notebook filter by collection (with nested)
- [x] Occurrences and sources: the same entry seen in several contexts (sentence, season/episode, page, timestamp, URL)
- [x] Collections UI (reorder by up/down buttons, keyboard friendly; drag-and-drop later if wanted): tree, breadcrumbs, create/rename/move/reorder/archive/delete, multi-select assignment, collection page with stats
- [x] Review and practice scoped to a collection (filters the existing queue; no new schedules) — D-050, also category and overdue/difficult/archive focus

### Phase 2: Smart Capture and Learning Inbox
- [x] Capture jobs (Postgres job table + worker), content hash idempotency — D-051
- [x] Extraction prompt: classify text into items (expression, phrasal verb, mistake), per-field confidence, validated schema — D-051
- [x] Learning Inbox: statuses, edit, approve/reject/regenerate, batch approve, retry — D-051, regenerate D-052
- [x] Automation levels (assisted, smart, highly automated) in settings; default assisted — D-052
- [x] Quick Add saves a draft to the inbox when fields are missing — D-052

### Phase 3: enrichment, provenance, duplicates
- [x] Field provenance and edit history; AI never overwrites user edits — D-053
- [x] Layered duplicate detection: normalized exact → punctuation/contraction/lemma variants → trigram similarity → AI judgement on the short list — D-054
- [x] Add-as-occurrence and merge flows — D-055
- [x] AI collection suggestions (existing, nested, new chain from the source title; approval before creating) — D-056

### Phase 4: multi-modal input
- [x] Storage abstraction; text file import (TXT, Markdown, CSV, SRT, VTT) read in parts, with progress, stop and resume — D-057
- [x] Document import (PDF, DOCX, XLSX) in an isolated worker — D-058
- [ ] Image OCR (vision provider), voice (STT provider), Web Share Target, URL capture with SSRF protection

### Phase 5: AI assistant with a validated tool layer and audit log
- [x] Conversational assistant on every page (floating button with page context) and full-screen `/assistant` with recent chats — D-059
- [x] Tool layer: search, collections, learning summary, difficult items, add entry, file in collection, create collection, review/practice links; confirmations for changes; AssistantAction audit trail — D-059
- [x] More tools: review insights (weakness analysis), quizzes answered in the chat, move/remove between collections, update an entry with old → new confirmation — D-060
- [x] Markdown replies, a free input with typing indicator, no outer scrolling, and app actions (theme, language, open a page) — D-061
- [ ] Later: merge and archive through the assistant (with confirmation), learning-session planning for tomorrow
### Phase 6: smart review (AI answer evaluation shown as advice; the user still picks Remembered/Difficult/Forgotten), new exercise types, weakness analysis
### Phase 7: notification snooze and daily cap, collection analytics, dashboard insights
### Phase 8: performance, security audit, accessibility, full regression
- [ ] Ship only the active language's dictionary to the browser (both EN and FA load today; the JS budget was raised from 300 to 320 KB on 2026-12-03, D-055)

## External provider requirements
| Capability | Needs from the owner | Without it |
| --- | --- | --- |
| Text AI | `OPENROUTER_API_KEY` (or OpenAI) | Mock provider in dev; capture saves raw items for manual completion |
| Speech-to-text | An OpenAI-compatible transcription key (OpenAI or Groq) | Voice tab explains it is off |
| OCR | A vision-capable model on the text provider | Image tab explains it is off |
| Payments | Zarinpal merchant ID; an international gateway choice | Upgrade button says payment opens soon |

## Database migrations (expansion)
- `20261202001000_collections`: Collection, CollectionEntry, VocabularySource, VocabularyOccurrence.
- `20261202002000_review_scope`: ReviewSession.scope, scopeKey.
- `20261203003000_capture_inbox`: Job, Capture, InboxItem (+ enums).
- `20261203010000_duplicate_layers`: pg_trgm (schema extensions), VocabularyEntry.matchKey + index, trigram GIN index on termNormalized.
- `20261203011000_entry_merge`: enum value EntryEventType.ENTRY_MERGED.
- `20261203005000_field_provenance`: VocabularyEntry.fieldSources, InboxItem.fieldSources (+ backfill of pending AI items).
- `20261203004000_inbox_automation`: UserSettings.automationLevel, autoSaveConfidence; Capture.autoSaved; InboxItem.source, autoApproved.

## Test results
See PROJECT_STATUS.md, updated with every PR.
