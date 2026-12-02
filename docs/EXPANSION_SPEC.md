# Expansion specification (owner brief, 2026-12-02)

The owner's full brief for the next stage of Vocab, kept verbatim so every session works from the same text. Progress and decisions live in DEVELOPMENT_PROGRESS.md and DECISIONS.md.

---

MASTER DEVELOPMENT PROMPT

AI-Powered Language Learning Automation & Intelligent Collections System

1. YOUR ROLE

You are acting as a Senior Software Architect, Senior Full-Stack Engineer, AI Engineer, UX/UI Designer, Database Architect, and QA Engineer.

Your responsibility is to extend the existing AI-powered English vocabulary learning application into a comprehensive, intelligent, highly automated language-learning platform.

This is an existing, implemented application. The current application is working correctly.

Your first priority is to understand the existing codebase and preserve all existing functionality.

Do not rebuild the application from scratch.

Do not replace working systems without a strong technical reason.

Do not introduce unnecessary dependencies, architectural complexity, or breaking changes.

You must inspect the existing implementation, identify its architecture, understand its database schema, APIs, authentication, UI components, and current learning logic before making changes.

Work directly within the existing repository.

Implement the requested features completely, not merely as UI mockups or placeholder components.

---

2. PRODUCT VISION

Transform the current application into an intelligent language-learning ecosystem that minimizes manual data entry and maximizes the user's ability to collect, organize, understand, memorize, and actively use English vocabulary and expressions.

The product should allow users to capture English learning material from virtually any supported source and automatically process, enrich, categorize, organize, and prepare it for learning.

The user should spend their time learning English, not filling out forms.

The platform should provide:

1. Intelligent vocabulary capture.
2. AI-powered content extraction.
3. Automated vocabulary enrichment.
4. Multiple input methods.
5. Intelligent duplicate detection.
6. Flexible hierarchical collections.
7. Context-aware vocabulary organization.
8. AI-powered learning assistance.
9. Intelligent spaced repetition.
10. Advanced review and progress analytics.
11. Automated notifications and reminders.
12. A unified learning inbox.
13. A seamless experience across desktop and mobile.

All systems must work together through a unified architecture.

---

3. CRITICAL DEVELOPMENT RULES

Before implementation:

1. Read the entire existing repository structure.
2. Read AGENTS.md and all existing development documentation.
3. Inspect the current database schema and migrations.
4. Inspect the existing vocabulary models and categories.
5. Inspect the current AI integration and prompts.
6. Inspect authentication, authorization, and API architecture.
7. Inspect existing review scheduling and history.
8. Inspect the current UI design system and responsive layouts.
9. Identify existing functionality that overlaps with requested features.
10. Identify technical limitations and potential migration risks.

Then create a detailed implementation plan.

Mandatory rules

- Preserve existing user data.
- Preserve all working functionality.
- Never delete existing records as part of a migration.
- Never silently overwrite user-edited content with AI-generated content.
- Do not introduce fake or simulated functionality.
- Do not leave important buttons without working actions.
- Do not use hardcoded demo data in production functionality.
- Validate all AI-generated output.
- Use database transactions for operations that require consistency.
- Use background jobs for long-running operations when appropriate.
- Handle loading, empty, success, and error states.
- Maintain backward compatibility whenever possible.
- Add database migrations instead of manually changing production database structures.
- Do not expose API keys or secrets in frontend code.
- Follow the existing project's architectural conventions unless a change is necessary.

If a feature requires an external provider, implement a proper provider abstraction and configuration. Do not pretend that an unsupported integration is functional.

If browser or PWA APIs have limitations, implement the best supported experience and clearly document those limitations.

---

4. INTELLIGENT VOCABULARY CAPTURE SYSTEM

Create a unified Smart Capture experience.

Users should have one primary input interface rather than navigating through multiple forms.

The system should accept different types of input and automatically determine what the user wants to save.

4.1 Smart Capture

Supported input:

- Single English word.
- English expression.
- Phrasal verb.
- Idiom.
- Collocation.
- Full sentence.
- Multiple sentences.
- Paragraph.
- Conversation transcript.
- Grammar mistake.
- English text with Persian explanations.
- Lists of vocabulary items.

Examples:

Input:

"I'm looking forward to meeting you."

The AI should recognize that this is a useful expression and generate the relevant educational information.

Another example:

"Get along with"

The AI should recognize it as a phrasal verb.

Another example:

"I am agree with you."

The AI should recognize this as an incorrect English construction and explain the correct form.

Required processing workflow

1. Receive input.
2. Normalize text.
3. Detect language.
4. Identify the content type.
5. Extract relevant vocabulary and expressions.
6. Classify each item.
7. Generate educational information.
8. Detect duplicates and similar entries.
9. Identify relevant contexts.
10. Suggest suitable collections.
11. Validate the generated information.
12. Present a review interface.
13. Allow editing, approval, rejection, and regeneration.
14. Save approved entries.

The user should be able to complete this workflow with minimal interaction.

4.2 Quick Add

Implement an extremely fast capture mode.

The user enters an expression and saves it with minimal steps.

Possible behavior:

- Automatically identify the expression.
- Generate missing information in the background.
- Save a draft or send it to the Learning Inbox.
- Allow later enrichment.

Do not force users to complete every field before capturing an item.

4.3 AI Automation Levels

Support configurable automation modes:

Mode 1: AI Assisted

AI generates suggestions, but the user reviews and approves the information.

Mode 2: Smart Automation

AI processes and enriches information automatically.

High-confidence items can be approved quickly, while uncertain information requires additional review.

Mode 3: Highly Automated

Items that satisfy configurable confidence and validation requirements may be saved automatically.

Uncertain items go to the Learning Inbox.

Never automatically overwrite user-edited data.

Implement configurable automation settings and safe defaults.

Confidence must be evaluated at the field level rather than relying exclusively on a single overall confidence score.

---

5. MULTI-MODAL CAPTURE SYSTEM

All input methods must connect to the same intelligent processing pipeline.

5.1 Text Capture

Support:

- Manual text input.
- Paste from clipboard.
- Multiple paragraphs.
- Multiple expressions.
- Mixed Persian and English text.

5.2 Voice Capture

Implement voice-based vocabulary capture.

Users should be able to speak naturally in:

- English.
- Persian.
- Mixed Persian and English.

Example:

"عبارت It's not my cup of tea رو به لغاتم اضافه کن."

The system should:

1. Record audio after explicit user action.
2. Transcribe the audio using an appropriate speech-to-text provider.
3. Identify vocabulary and commands.
4. Extract relevant expressions.
5. Enrich the extracted information.
6. Present the results for review.

Support voice notes and audio-file uploads where technically feasible.

Do not assume that browser-based speech recognition is universally supported.

Use an appropriate provider abstraction.

5.3 Image Capture and OCR

Allow users to upload or capture images containing English text.

Examples:

- Book pages.
- Screenshots.
- Subtitles.
- Handwritten or printed notes.
- Highlighted paragraphs.
- Educational materials.

Workflow:

1. Image upload.
2. OCR processing.
3. Text extraction.
4. English content identification.
5. Vocabulary extraction.
6. AI enrichment.
7. Duplicate detection.
8. Collection suggestions.
9. Review and approval.

Preserve the original image as an optional source attachment.

5.4 File Import

Support:

- TXT
- PDF
- DOCX
- XLSX
- CSV
- Supported subtitle formats such as SRT and VTT.
- Other practical text-based formats where appropriate.

Extract useful vocabulary from uploaded documents.

For large files:

- Process asynchronously.
- Show progress.
- Allow cancellation when safe.
- Provide processing status.
- Handle partial failures.
- Avoid duplicate processing.

5.5 Share-to-Learn

Implement the best possible sharing experience.

Users should be able to send content from supported applications to the learning platform.

Potential sources:

- YouTube.
- Browser.
- Telegram.
- Instagram.
- Reading applications.
- Other supported Android applications.

For the current PWA architecture:

- Investigate Web Share Target API.
- Implement supported sharing functionality.
- Support URL and text sharing.
- Provide clipboard paste as a fallback.
- Provide manual upload when sharing is unavailable.

Do not claim that a PWA can receive all Android share intents on every browser.

Keep the architecture ready for a future native mobile application or wrapper if required.

5.6 URL and Web Content Capture

Allow users to submit URLs.

Where technically and legally supported:

- Retrieve accessible page content.
- Extract readable text.
- Process captions or transcripts when available.
- Extract English expressions.
- Preserve source URL and metadata.

Do not bypass authentication, paywalls, DRM, or access controls.

Do not assume that every website or video platform permits automated content retrieval.

When automatic extraction is unavailable, provide a clear fallback for pasted transcripts or uploaded files.

---

6. UNIFIED AI PROCESSING PIPELINE

Build a centralized and reusable processing architecture.

All input methods must use the same core pipeline.

Suggested architecture:

INPUT

- Text
- Voice
- Image
- OCR
- Share
- URL
- Files
- Bulk Import

PROCESSING

- Extract
- Normalize
- Detect Language
- Classify
- Enrich
- Context Detection
- Duplicate Detection
- Collection Suggestion
- Validation

REVIEW

- Preview
- Edit
- Approve
- Reject
- Regenerate
- Batch Approve

STORAGE

- Vocabulary Entries
- Vocabulary Occurrences
- Sources
- Collections
- Review History

Implement this pipeline as modular services.

Do not duplicate AI processing logic across separate features.

Use background processing for expensive operations.

Track processing status and errors.

Support retries without creating duplicate records.

---

7. INTELLIGENT LEARNING INBOX

Create a dedicated Learning Inbox.

This is the central destination for content captured through different input methods.

The inbox should display:

- New captures.
- Processing items.
- Successfully processed items awaiting approval.
- Items requiring manual attention.
- Failed processing jobs.
- Potential duplicates.
- Items ready for batch approval.

Required capabilities

- Preview extracted entries.
- Edit individual entries.
- Edit multiple entries.
- Approve individual entries.
- Approve multiple entries.
- Reject entries.
- Regenerate AI information.
- Reassign categories.
- Change suggested collections.
- Retry failed processing.
- Search and filter inbox items.

The interface must make it extremely easy to process many entries.

Provide clear explanations when AI is uncertain.

Do not force users to manually review every field when the information is reliable and automation settings permit simplified approval.

---

8. VOCABULARY ORGANIZATION SYSTEM

Preserve and extend the existing vocabulary categories.

The main vocabulary categories include:

1. Expressions & Collocations
2. Phrasal Verbs
3. Common Mistakes
4. Archive

If the current application contains additional established categories, preserve them.

Each vocabulary entry should have a primary linguistic category.

However, linguistic categories must remain independent of user-defined collections.

A vocabulary entry can belong to multiple collections.

---

9. FLEXIBLE HIERARCHICAL COLLECTIONS SYSTEM

This is a major new product feature.

Create a fully flexible Collections system.

Users must be able to create, rename, edit, organize, move, archive, and delete their own collections.

Collections must support unlimited practical nesting depth, subject to reasonable technical safeguards.

Do not hardcode collection types or hierarchy levels.

9.1 Example: Friends Collection

A user might create:

Friends
├── Season 1
│   ├── Episode 1
│   │   ├── Expressions
│   │   ├── Phrasal Verbs
│   │   └── Common Mistakes
│   ├── Episode 2
│   │   ├── Expressions
│   │   └── Phrasal Verbs
│   └── Episode 3
└── Season 2
├── Episode 1
└── Episode 2

The above is an example, not a predefined structure.

Users must be able to create their own hierarchy.

9.2 Other Collection Examples

Business English
├── Meetings
├── Negotiation
├── Sales
└── Networking

Books
├── Atomic Habits
├── Think and Grow Rich
└── The Psychology of Money

Daily English
├── Everyday Expressions
├── Informal English
└── Common Conversations

Travel English
├── Airports
├── Hotels
└── Restaurants

9.3 Collection Requirements

Each collection should support:

- Name.
- Description.
- Optional icon.
- Optional cover image.
- Parent collection.
- Creation date.
- Updated date.
- User ownership.
- Display order.
- Visibility or status where appropriate.

Users should be able to:

- Create root collections.
- Create nested collections.
- Rename collections.
- Move collections.
- Reorder collections.
- Change parent collections.
- Add and remove vocabulary entries.
- Add multiple entries at once.
- Search within a collection.
- Filter by vocabulary category.
- View collection statistics.
- Archive collections.
- Restore archived collections.
- Delete collections safely.

Deleting a collection must not automatically delete its vocabulary entries.

When a collection is deleted, preserve the underlying vocabulary entries and their review history.

9.4 Multiple Collection Membership

A vocabulary entry must be assignable to multiple collections.

Example:

"Get along with"

Primary category:
Phrasal Verbs

Collection memberships:

- Friends → Season 1 → Episode 2
- Everyday English
- Social Conversations

Do not create separate independent vocabulary records merely because an item belongs to multiple collections.

Use a proper many-to-many relationship.

9.5 Collection-Specific Context

A vocabulary entry can appear in different sources and contexts.

For example, the same expression may appear in three episodes.

Do not discard these separate occurrences.

Create a suitable data model that separates:

1. The vocabulary entry itself.
2. Its occurrences in different contexts.
3. Its source information.
4. Its collection memberships.

An occurrence may contain:

- Original sentence.
- Surrounding context.
- Source title.
- Season.
- Episode.
- Page number.
- Timestamp.
- URL.
- Capture date.
- Original media or file reference.

A single vocabulary entry may have multiple occurrences.

9.6 AI Collection Suggestions

The AI should understand the user's collection structure.

When content is captured, it should:

- Suggest existing collections.
- Suggest nested collections.
- Recommend creating a new collection when appropriate.
- Detect whether the content belongs to an existing source.
- Suggest the correct episode or chapter when metadata is available.

Never create large numbers of unnecessary collections automatically.

Require user approval before creating new collection structures unless the user has explicitly enabled this behavior.

9.7 Collection-Specific Learning

Users should be able to learn from individual collections.

Examples:

- Review all expressions from Friends Season 1.
- Generate a test from Episode 3.
- Practice vocabulary from a particular book.
- Generate speaking exercises from Business English → Negotiation.
- Identify difficult vocabulary within a specific collection.

Collection filtering must work with the existing spaced-repetition engine.

Reviewing an entry through a collection must not create an independent vocabulary record or an unrelated review history.

---

10. ADVANCED DUPLICATE DETECTION

Implement intelligent duplicate detection.

The system should detect:

1. Exact duplicates.
2. Case-insensitive duplicates.
3. Whitespace and punctuation variations.
4. Similar expressions.
5. Morphological variations.
6. Potentially equivalent vocabulary items.

Examples:

- "look forward to"
- "Look Forward To"

These should be recognized as the same normalized expression.

However:

"Look forward to"

and

"I'm looking forward to meeting you"

should not automatically be merged.

The system should distinguish between:

- Same vocabulary entry.
- Related expression.
- Different grammatical construction.
- Different meaning.
- New occurrence of an existing expression.

When a duplicate is found:

- Suggest the existing entry.
- Preserve the new context.
- Allow the user to add a new occurrence.
- Allow merging when appropriate.
- Never silently discard meaningful information.

Implement deterministic normalization before expensive AI similarity checks.

---

11. AI VOCABULARY ENRICHMENT

For each vocabulary entry, generate relevant educational information.

The data structure should adapt to the content type.

11.1 General Information

Where applicable:

- Expression.
- Meaning in Persian.
- English definition.
- Pronunciation.
- IPA.
- Part of speech.
- Grammatical structure.
- Difficulty level.
- Register and formality.
- Common contexts.
- Example sentences.
- Persian translations.
- Synonyms.
- Related expressions.
- Common mistakes.
- Usage notes.

11.2 Phrasal Verbs

Additional information:

- Verb + particle structure.
- Transitive or intransitive.
- Separable or inseparable.
- Formality.
- Multiple meanings.
- Example sentences.

11.3 Expressions and Collocations

Additional information:

- Natural usage.
- Typical situations.
- Common collocations.
- Sentence patterns.
- Formal/informal alternatives.
- Contextual examples.

11.4 Common Mistakes

Additional information:

- Incorrect form.
- Correct form.
- Explanation.
- Underlying grammatical rule.
- Similar mistakes.
- Additional examples.

All fields must be editable.

AI-generated information must be distinguishable from user-provided and user-edited information.

Maintain provenance and edit history where appropriate.

AI must never overwrite user edits without explicit authorization.

---

12. AI LEARNING ASSISTANT

Implement a conversational AI assistant connected to the actual application backend.

This must be more than a generic chatbot.

The assistant should be able to interact with the user's real vocabulary, collections, review history, and learning statistics through secure application APIs.

Example commands

"Add 'It's not my cup of tea' to my vocabulary."

"Extract useful expressions from this text."

"Find all the phrasal verbs I have learned from Friends."

"Show me my most difficult expressions."

"Create a test from Friends Season 1 Episode 2."

"Analyze my recent mistakes."

"Generate a speaking exercise using my archived vocabulary."

"Find all expressions related to business networking."

"Move these expressions into Business English → Negotiation."

"Show me all the items I have not reviewed for more than 14 days."

"Create a learning session for tomorrow."

Required capabilities

- Search vocabulary.
- Search collections.
- Create vocabulary entries.
- Update approved fields.
- Organize collections.
- Generate tests.
- Generate exercises.
- Analyze review performance.
- Recommend learning activities.
- Explain grammar.
- Provide contextual examples.
- Identify recurring weaknesses.

Architecture

Implement a secure tool/action layer.

The AI must not directly execute arbitrary database queries.

All actions must go through validated backend services.

Use structured tool definitions and strict authorization.

Require confirmation for destructive actions and other sensitive changes.

Maintain an audit trail for important AI actions.

---

13. SMART REVIEW SYSTEM

Extend the current spaced-repetition functionality.

Preserve the existing learning logic and review history.

Support:

- Vocabulary review.
- Expression review.
- Recognition exercises.
- Active recall.
- Translation exercises.
- Sentence completion.
- Contextual usage.
- Speaking practice.
- Typing practice.
- Listening exercises.
- AI-generated quizzes.

13.1 AI-Assisted Answer Evaluation

Users should be able to answer using their own words.

AI should evaluate semantic correctness rather than relying exclusively on exact string matching.

Accept:

- Valid paraphrases.
- Equivalent meanings.
- Natural alternative constructions.
- Correct contextual usage.

Identify:

- Incorrect meaning.
- Grammatical mistakes.
- Incomplete answers.
- Incorrect register.
- Unnatural constructions.

Provide useful explanations.

13.2 Review Decisions

Preserve the existing review decisions:

- Remembered.
- Difficult.
- Forgotten.

AI evaluation must not independently and invisibly change the spaced-repetition schedule.

The review engine must remain deterministic, explainable, and auditable.

Use the existing scheduling policy unless a separately documented and approved improvement is necessary.

13.3 Collection-Based Review

Allow users to start reviews from:

- All vocabulary.
- A specific linguistic category.
- A specific collection.
- A nested collection.
- Multiple selected collections.
- Archive.
- Difficult vocabulary.
- Overdue vocabulary.

Respect existing review schedules.

Avoid creating duplicate scheduling records when an item is reviewed from multiple locations.

13.4 Archive and Review History

Preserve the existing Archive functionality.

Implement explicit historical tracking for:

- Every review attempt.
- Every archive transition.
- Every reactivation.
- Every archive review cycle.
- Every recovery event.
- Previous scheduling states.

Do not delete historical review records when an item is moved between active learning and archive.

Support the existing archive review intervals and recovery behavior.

---

14. AI-GENERATED LEARNING ACTIVITIES

Implement a flexible exercise generation system.

AI should be able to generate:

- Multiple-choice questions.
- Fill-in-the-blank questions.
- Translation exercises.
- Sentence-building exercises.
- Contextual usage tests.
- Grammar exercises.
- Speaking prompts.
- Listening exercises where supported.
- Conversation simulations.

Exercise generation should support filters:

- Collection.
- Vocabulary category.
- Difficulty.
- Date range.
- Learning status.
- Weakness area.
- Number of questions.

Store exercise results and relevant performance metrics.

Do not generate exercises containing vocabulary outside the requested scope unless the user permits it.

---

15. NOTIFICATIONS AND AUTOMATIONS

Build a configurable notification and reminder system.

Support notifications for:

- Scheduled vocabulary reviews.
- Overdue reviews.
- Daily learning sessions.
- Learning streaks.
- Incomplete learning sessions.
- Important learning recommendations.
- User-created reminders.
- Learning goals.

Allow users to configure:

- Notification types.
- Preferred notification times.
- Quiet hours.
- Frequency.
- Snooze.
- Daily notification limits.
- Enable/disable settings.

Avoid notification fatigue.

Use the appropriate notification architecture for the existing platform.

For PWA:

- Implement supported Web Push notifications.
- Handle permissions.
- Support service-worker-based notifications where available.
- Provide a fallback when notifications are unsupported.

Do not assume that a PWA can send unrestricted background notifications without permission and infrastructure.

---

16. DASHBOARD AND ANALYTICS

Create or extend the dashboard to provide meaningful insights.

Show:

- Total vocabulary entries.
- Total expressions.
- Total phrasal verbs.
- Total common mistakes.
- Active learning items.
- Archived items.
- Items due today.
- Overdue items.
- Learning streak.
- Weekly learning activity.
- Monthly progress.
- Review accuracy.
- Difficult vocabulary.
- Frequently forgotten items.
- Collection statistics.
- Learning consistency.

Provide useful visualizations.

The dashboard should help users understand:

- What they know.
- What they struggle with.
- What they should learn next.
- Whether their learning habits are improving.

Avoid meaningless vanity metrics.

---

17. SEARCH AND DISCOVERY

Implement a unified search experience.

Users should be able to search across:

- Vocabulary.
- Expressions.
- Meanings.
- Examples.
- Contexts.
- Collections.
- Sources.
- Learning history.

Support:

- Exact search.
- Partial matching.
- Fuzzy matching.
- Persian and English queries.
- Filters.
- Sorting.
- Collection-based search.
- Category-based search.

Where useful, support semantic search through embeddings or another appropriate mechanism.

Do not introduce expensive semantic infrastructure without a clear use case.

---

18. DATABASE AND DATA MODEL DESIGN

Inspect the existing schema before changing it.

Extend the existing models rather than duplicating them.

The following are conceptual entities. Adapt names and relationships to the existing database architecture.

Suggested entities

User

VocabularyEntry

VocabularyCategory

VocabularyOccurrence

VocabularySource

Collection

CollectionMembership

LearningInboxItem

CaptureJob

ProcessingJob

AIEnrichment

AIActionLog

ReviewAttempt

ReviewSchedule

ArchiveHistory

Exercise

ExerciseAttempt

Notification

NotificationPreference

UserAutomationSettings

Important relationships

- A user owns multiple vocabulary entries.
- A vocabulary entry has one primary linguistic category.
- A vocabulary entry can have multiple collection memberships.
- A collection can have one parent collection.
- A collection can have multiple child collections.
- A vocabulary entry can have multiple occurrences.
- An occurrence can reference its source.
- A vocabulary entry can have multiple review attempts.
- A vocabulary entry must preserve its learning history.
- A capture job can produce multiple inbox items.
- AI-generated fields must preserve provenance.

Collection data integrity

Enforce:

- User ownership.
- Parent collection ownership.
- No cross-user collection membership.
- No circular parent relationships.
- Safe deletion.
- Referential integrity.
- Appropriate indexing.

Prevent users from accessing other users' vocabulary or collections.

Use recursive queries, materialized paths, closure tables, or another suitable hierarchy strategy based on the existing stack.

Choose a scalable implementation and document the trade-offs.

---

19. AI PROVIDER ARCHITECTURE

Create or extend a provider-independent AI architecture.

The application should not be tightly coupled to one AI provider.

Support configurable providers for:

- Text generation.
- Structured extraction.
- Speech-to-text.
- OCR.
- Embeddings.
- Other required AI tasks.

Implement:

- Structured outputs.
- Schema validation.
- Retry handling.
- Timeouts.
- Error handling.
- Rate limits.
- Token/cost tracking where practical.
- Prompt versioning.
- Provider configuration.
- Logging without exposing sensitive user data.

Do not trust AI output without validation.

AI-generated content should be treated as untrusted input until validated.

Use different prompts and schemas for different vocabulary types.

---

20. USER EXPERIENCE AND DESIGN REQUIREMENTS

The user experience is a major part of this project.

The platform must feel like a polished, premium, modern language-learning product.

Maintain the existing design language unless there is a compelling reason to improve it.

Design principles

- Beautiful and modern.
- Minimal and clean.
- Fast and responsive.
- Intuitive navigation.
- Low cognitive load.
- Smooth transitions.
- Consistent spacing.
- Clear typography.
- Excellent mobile experience.
- Accessible controls.
- Proper loading and empty states.

Main navigation suggestions

Organize navigation logically around:

- Dashboard.
- Smart Capture.
- Learning Inbox.
- Vocabulary.
- Collections.
- Review.
- AI Assistant.
- Analytics.
- Settings.

Adapt this to the existing navigation system rather than introducing unnecessary duplication.

Collections UI

The Collections interface should support:

- Hierarchical tree navigation.
- Expand/collapse.
- Breadcrumbs.
- Search.
- Collection overview.
- Nested collection management.
- Drag-and-drop organization where practical.
- Multi-select vocabulary assignment.
- Contextual actions.
- Responsive mobile navigation.

Avoid overcrowded interfaces.

Smart Capture UI

Provide a unified capture interface with intuitive input options.

The user should not have to navigate through multiple separate pages for text, image, voice, and file capture.

Use a clean tabbed or contextual interaction model.

Learning Inbox UI

Make reviewing and approving extracted vocabulary extremely fast.

Support both individual and batch workflows.

---

21. SECURITY AND PRIVACY

Implement secure access control throughout the application.

Requirements:

- Validate user ownership on every relevant operation.
- Secure file uploads.
- Validate file types and sizes.
- Protect against malicious file content.
- Restrict AI actions by user permissions.
- Prevent unauthorized collection access.
- Avoid exposing secrets.
- Validate external URLs.
- Protect against SSRF in URL processing.
- Rate-limit expensive operations.
- Secure background jobs.
- Handle personal data appropriately.
- Provide safe deletion and retention behavior.

Never trust frontend-provided ownership identifiers.

All permissions must be verified on the backend.

---

22. PERFORMANCE AND SCALABILITY

The system must be designed for growth.

Consider:

- Efficient database queries.
- Proper indexing.
- Pagination.
- Background processing.
- Caching where appropriate.
- File storage abstraction.
- AI request batching.
- Request deduplication.
- Job retries.
- Queue monitoring.
- Rate limiting.
- Avoiding unnecessary AI calls.

Do not send the same content to AI repeatedly when an existing validated result can be reused safely.

Keep the user interface responsive while long-running operations execute.

---

23. TESTING REQUIREMENTS

Write and maintain appropriate tests.

Unit tests

Test:

- Text normalization.
- Vocabulary classification.
- Duplicate detection.
- AI output validation.
- Collection hierarchy rules.
- Collection membership.
- Review scheduling.
- Archive transitions.
- Permission checks.

Integration tests

Test:

- Capture pipeline.
- File processing.
- AI enrichment.
- Inbox approval.
- Collection creation and editing.
- Multiple collection memberships.
- Vocabulary occurrences.
- Review history.
- Notifications.
- AI assistant actions.

End-to-end tests

Test complete workflows:

1. Add an expression manually.
2. Capture a paragraph and extract multiple expressions.
3. Upload an image and extract vocabulary.
4. Upload a supported document.
5. Process a voice recording.
6. Submit a supported URL.
7. Detect a duplicate.
8. Approve multiple inbox items.
9. Create a nested collection.
10. Assign one entry to multiple collections.
11. Generate a test from a collection.
12. Complete a review.
13. Verify review history.
14. Archive and reactivate an entry.
15. Verify notification preferences.
16. Verify user isolation.

Run all relevant tests after implementation.

Fix regressions before marking a phase complete.

---

24. IMPLEMENTATION PHASES

Do not attempt to implement everything in one uncontrolled change.

Use the following development phases.

Phase 0 — Repository Audit

- Inspect the existing codebase.
- Understand current functionality.
- Identify existing reusable services.
- Document architecture.
- Identify database migration requirements.
- Create an implementation plan.
- Identify technical risks.

Do not make unnecessary changes during this phase.

Phase 1 — Core Architecture and Collections

- Design and implement the Collections data model.
- Add hierarchical collection management.
- Add multiple collection memberships.
- Add vocabulary occurrence and context support.
- Implement collection navigation.
- Implement search and filtering.
- Add migration and tests.

Phase 2 — Unified Capture and Learning Inbox

- Implement Smart Capture.
- Implement Quick Add.
- Implement text extraction.
- Implement centralized processing jobs.
- Implement Learning Inbox.
- Implement batch approval.
- Implement AI confidence and validation.

Phase 3 — AI Enrichment and Duplicate Detection

- Implement category-specific enrichment.
- Implement field-level provenance.
- Implement normalization.
- Implement duplicate detection.
- Implement contextual occurrence management.
- Implement AI collection suggestions.

Phase 4 — Multi-Modal Input

- Voice capture.
- OCR and image capture.
- File import.
- Bulk import.
- Share-to-Learn.
- URL extraction.
- Processing progress and failure recovery.

Phase 5 — AI Learning Assistant

- Conversational interface.
- Secure tool/action layer.
- Vocabulary operations.
- Collection operations.
- Search.
- Exercise generation.
- Learning analytics.
- Confirmation workflows.

Phase 6 — Smart Review and Learning Activities

- AI-assisted answer evaluation.
- Review modes.
- Collection-based learning.
- Speaking and writing practice.
- Exercise history.
- Weakness analysis.
- Archive history improvements.

Phase 7 — Notifications and Analytics

- Notification infrastructure.
- User preferences.
- Review reminders.
- Learning statistics.
- Collection analytics.
- Dashboard improvements.

Phase 8 — Optimization and Production Readiness

- Performance improvements.
- Security audit.
- Accessibility.
- Responsive UI.
- Error handling.
- Integration tests.
- End-to-end tests.
- Deployment documentation.
- Final regression testing.

You may adjust phase boundaries if the existing architecture requires it, but do not omit any requested capability.

---

25. DEFINITION OF DONE

A feature is not complete merely because its frontend page exists.

Each feature must include:

- Functional frontend.
- Functional backend.
- Database support where required.
- API validation.
- Authentication and authorization.
- Loading and error states.
- Proper persistence.
- Tests.
- Responsive behavior.
- Documentation.

Do not mark incomplete integrations as complete.

If an external provider requires API credentials, implement the integration and configuration system, document the required environment variables, and clearly state what remains dependent on credentials.

The final product must not contain fake functionality.

---

26. DEVELOPMENT WORKFLOW

Work autonomously and incrementally.

At the beginning:

1. Read AGENTS.md.
2. Inspect the repository.
3. Audit existing features.
4. Prepare the implementation plan.
5. Identify dependencies and risks.
6. Begin with the highest-priority foundational changes.

For every development phase:

1. Explain the objective.
2. Identify files and services that need changes.
3. Implement the backend.
4. Implement database migrations.
5. Implement the frontend.
6. Add tests.
7. Run tests and relevant checks.
8. Fix discovered issues.
9. Update documentation.
10. Summarize completed work.
11. Identify remaining work.

Maintain a development progress document such as DEVELOPMENT_PROGRESS.md.

Track:

- Completed features.
- In-progress features.
- Pending features.
- Known issues.
- Database migrations.
- External provider requirements.
- Architectural decisions.
- Test results.

Do not repeatedly redo completed work.

Do not assume that a feature is complete just because it was previously discussed.

Verify implementation in the actual codebase.

GitHub workflow

Use the existing repository and branching conventions.

Prefer small, logical, reviewable changes.

Do not push directly to protected branches.

Do not commit secrets, credentials, or generated sensitive files.

Preserve existing uncommitted user work.

If GitHub pull requests are part of the existing workflow, create appropriately scoped PRs and provide meaningful descriptions.

---

27. CONTINUATION INSTRUCTIONS

This project may be developed across multiple AI-agent sessions.

When the user says:

"Continue"

You must:

1. Re-read AGENTS.md.
2. Read DEVELOPMENT_PROGRESS.md.
3. Inspect the current Git state.
4. Verify the actual implementation status.
5. Identify the next incomplete task.
6. Continue from that point.

Never restart the project.

Never repeat completed work without a technical reason.

Never assume that another agent has completed work unless it is verified in the repository.

If you discover incomplete or broken functionality from a previous session, resolve it before proceeding when it blocks the next phase.

When working with another AI coding agent, do not assume shared memory or conversation context. The repository documentation and verified code are the source of truth.

---

28. FINAL OBJECTIVE

Deliver a production-ready, extensible AI-powered language-learning platform in which users can:

- Capture English vocabulary from almost any supported source.
- Extract multiple useful expressions automatically.
- Enrich vocabulary with accurate educational information.
- Organize learning material using flexible hierarchical collections.
- Preserve multiple contexts for the same expression.
- Review vocabulary intelligently.
- Practice speaking, writing, listening, and reading.
- Ask an AI assistant to interact with their real learning data.
- Track progress and identify weaknesses.
- Receive intelligent reminders.
- Spend significantly less time on manual data entry.

The system must feel like one unified intelligent product, not a collection of disconnected features.

Prioritize correctness, maintainability, excellent UX, data integrity, security, and real functionality over implementation speed.

Start by auditing the existing repository and preparing the implementation plan. Then begin development without waiting for additional instructions, unless a genuinely blocking decision or missing credential makes progress impossible.