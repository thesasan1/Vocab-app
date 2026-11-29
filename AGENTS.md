AGENTS.md

MASTER PRODUCT SPECIFICATION & AUTONOMOUS DEVELOPMENT GUIDE

Product: AI-Powered Vocabulary Learning & Retention Platform
Document Type: Master PRD + Technical Specification + Agent Operating Instructions
Version: 3.0
Status: Active Master Specification
Platform: Progressive Web Application (PWA)
Architecture: Full-stack, modular, API-first
Development Approach: Autonomous, incremental, repository-driven development

---

PART I — PRODUCT DEFINITION

1. PRODUCT VISION

1.1 Product Overview

Build a premium, intelligent vocabulary learning and retention platform.

The platform helps users collect, organize, understand, practice, and permanently retain English vocabulary, expressions, phrasal verbs, collocations, and common mistakes.

It combines:

- A structured digital vocabulary notebook.
- AI-powered vocabulary information generation.
- Category-specific vocabulary schemas.
- Spaced repetition.
- Active recall.
- Long-term archive retention.
- Automatic daily review planning.
- Intelligent practice.
- AI language assistance.
- Learning analytics.
- Configurable notifications.
- Habit and consistency tracking.
- A polished, premium user experience.

This must be a complete learning platform, not a simple flashcard application.

1.2 Core Philosophy

The primary objective is not to save as many words as possible.

The objective is to help users genuinely understand, recall, use, and retain vocabulary over the long term.

The core learning loop:

1. Discover a new word or expression.
2. Add it to the correct category.
3. Use AI to complete its information.
4. Review it through active recall.
5. Practice using it in new contexts.
6. Demonstrate mastery.
7. Move it into long-term retention.
8. Review it at appropriate intervals.
9. Reactivate it if forgotten.
10. Preserve its complete learning history.

1.3 Product Principles

All product and engineering decisions must follow these principles:

- Learning effectiveness over vanity metrics.
- Active recall over passive reading.
- Long-term retention over short-term completion.
- Minimal friction when adding vocabulary.
- AI assistance without losing user control.
- Accurate and transparent progress tracking.
- Independent schedules for individual vocabulary entries.
- Permanent historical learning records.
- Beautiful but functional design.
- Reliable behavior over superficial feature completeness.
- Privacy and data ownership.
- Maintainable architecture.

1.4 Target Experience

The application should feel like a combination of:

- A premium productivity application.
- An intelligent personal language coach.
- A structured knowledge-management system.
- A personalized learning dashboard.

The experience must be simple enough for daily use but powerful enough to manage thousands of vocabulary entries.

---

2. PRODUCT SCOPE

2.1 Initial Platform

The first production release must be a Progressive Web Application.

Requirements:

- Desktop support.
- Tablet support.
- Mobile support.
- Installability where supported.
- Responsive interface.
- Service worker.
- Offline fallback.
- Web Push notifications where supported.

Do not develop separate native Android or iOS applications in the initial version.

2.2 Future Compatibility

The backend must be independent of the frontend.

Future React Native / Expo applications should be able to reuse the same API, authentication, database, learning engine, and notification services.

Do not make native development a dependency of the initial release.

2.3 Product Scope

The initial product includes:

1. Authentication and user management.
2. Vocabulary notebook.
3. Category-specific vocabulary management.
4. AI vocabulary assistant.
5. Active spaced repetition.
6. Archive and long-term retention.
7. Permanent review history.
8. Daily review queue.
9. Practice module.
10. Dashboard.
11. Analytics.
12. Notification system.
13. Settings.
14. PWA capabilities.
15. Administrative and operational foundations.

Advanced AI speaking capabilities may be implemented after the core learning system is stable.

---

PART II — APPLICATION STRUCTURE

3. APPLICATION NAVIGATION

The application must include these primary sections:

1. Dashboard
2. My Notebook
3. Daily Review
4. Practice
5. AI Assistant
6. Analytics
7. Notifications
8. Settings

Use an appropriate responsive navigation structure.

Desktop:

- Sidebar navigation.
- Clear page hierarchy.
- Optional collapsible sidebar.

Mobile:

- Compact navigation.
- Easy access to Daily Review.
- Quick Add action.
- No unnecessary horizontal scrolling.

The most important daily action must remain immediately accessible: starting the review session.

---

4. AUTHENTICATION AND USER MANAGEMENT

Implement secure authentication.

Required capabilities:

- Registration.
- Login.
- Logout.
- Password reset.
- Email verification.
- Session management.
- User profile.
- Account settings.
- Account deletion.
- Secure password hashing.
- Authentication guards.
- Ownership validation.

Prepare the architecture for future OAuth providers.

Users must never be able to access another user's private vocabulary, review history, AI records, notification subscriptions, or analytics.

All user-owned database queries must enforce ownership at the backend level.

---

PART III — VOCABULARY MANAGEMENT

5. VOCABULARY NOTEBOOK

5.1 Primary Categories

The application starts with four categories:

1. Expressions & Collocations
2. Phrasal Verbs
3. Common Mistakes
4. Archive

The first three are active learning categories.

Archive is a separate long-term retention state and collection.

The category architecture must be extensible.

5.2 Entry Management

Users must be able to:

- Create entries.
- Edit entries.
- Delete entries.
- Search entries.
- Filter entries.
- Sort entries.
- Add tags.
- View entry details.
- View learning status.
- View upcoming review dates.
- View complete review history.
- View learning cycles.
- View archive cycles.
- View reactivation events.

Support efficient pagination and large collections.

5.3 Expressions & Collocations Schema

Fields:

- Expression.
- Meaning in Persian.
- Meaning in English.
- Example sentence.
- Additional example.
- Context / Situation.
- Register: formal, informal, neutral.
- Common combinations.
- Related expressions.
- Pronunciation.
- Notes.
- Tags.

5.4 Phrasal Verbs Schema

Fields:

- Phrasal verb.
- Main meaning in Persian.
- Explanation in English.
- Verb pattern.
- Transitive / Intransitive.
- Separable / Inseparable.
- Example sentence.
- Additional examples.
- Common objects.
- Synonyms.
- Related phrasal verbs.
- Register.
- Pronunciation.
- Notes.
- Tags.

5.5 Common Mistakes Schema

Fields:

- Incorrect sentence.
- Correct sentence.
- Explanation in Persian.
- Explanation in English.
- Grammar rule.
- Why the mistake happens.
- Additional correct examples.
- Related mistakes.
- Tags.

5.6 Extensible Field Architecture

Category-specific fields must not be forced into one rigid generic form.

Use a maintainable schema strategy.

The implementation may use relational fields, validated JSON fields, or a hybrid approach.

Whichever approach is selected must support:

- Category-specific validation.
- Type-safe frontend forms.
- Searchable fields where appropriate.
- Schema evolution.
- Database migrations.
- AI output validation.
- Data export and import.

Document the selected approach.

5.7 Entry Status

Use explicit statuses:

- New
- Learning
- Review Due
- Difficult
- Mastered
- Archived
- Reactivated

Avoid inconsistent status transitions.

The backend learning domain must be the source of truth.

---

6. QUICK ADD EXPERIENCE

Adding vocabulary must require minimal effort.

The user should be able to:

1. Select a category.
2. Enter a word or expression.
3. Select an input mode.
4. Generate or enter information.
5. Review the result.
6. Save.

The interface should minimize unnecessary steps.

Provide an accessible Quick Add action from the main application navigation and Dashboard.

Support keyboard-friendly input and mobile-friendly forms.

Avoid requiring the user to complete every optional field.

---

PART IV — AI VOCABULARY ASSISTANT

7. AI ASSISTANT

7.1 Purpose

AI should reduce the manual effort required to build high-quality vocabulary records.

The user enters a vocabulary item and the AI completes relevant fields according to the selected category.

7.2 Input Modes

Auto-fill

The user enters an item and selects a category.

AI generates all relevant fields.

Manual

The user fills the fields independently.

AI is not required.

Hybrid

The user enters some information manually and asks AI to complete only the missing fields.

AI must never silently overwrite existing user-entered information.

7.3 Generation Workflow

1. Receive vocabulary item.
2. Receive selected category.
3. Load the category-specific schema.
4. Build a structured AI request.
5. Generate a response.
6. Validate the response.
7. Display an editable preview.
8. Allow acceptance, rejection, or regeneration.
9. Save only after user approval.

7.4 AI Output Rules

- Return structured JSON.
- Follow the category schema.
- Generate natural English.
- Provide accurate Persian explanations.
- Include realistic examples.
- Avoid unnecessary information.
- Identify ambiguity.
- Do not fabricate pronunciation.
- Do not invent grammatical properties.
- Support partial generation.
- Handle uncertain answers honestly.

7.5 AI User Controls

Provide:

- Accept all.
- Edit individual fields.
- Regenerate all.
- Regenerate selected fields.
- Reject.
- Copy.
- Save after approval.

7.6 AI Architecture

Implement an AI provider abstraction.

The application must not depend directly on one provider.

Support:

- Provider adapters.
- Prompt templates.
- Prompt versioning.
- Structured output.
- Schema validation.
- Usage tracking.
- Error handling.
- Retry limits.
- Rate limiting.
- Timeout handling.
- Cost tracking where available.

Never expose private provider credentials to the frontend.

7.7 AI Data Integrity

- AI-generated data requires user approval before saving.
- Existing manual values must never be overwritten without explicit permission.
- AI requests must be logged.
- Prompt version must be recorded.
- Invalid responses must be rejected or safely repaired.
- AI failures must not destroy user input.
- Partial AI failures must not prevent manual editing.

7.8 Future AI Capabilities

Prepare for:

- AI speaking partner.
- Conversation simulation.
- Sentence correction.
- Contextual vocabulary quizzes.
- Personalized study recommendations.
- Weakness analysis.
- Pronunciation assistance where supported.

Do not sacrifice the core learning engine to implement advanced AI features prematurely.

---

PART V — LEARNING AND RETENTION ENGINE

8. SPACED REPETITION ENGINE

This is a core domain system.

It must be implemented independently of the frontend and must be fully unit-testable.

8.1 Active Learning Schedule

Every vocabulary entry starts an independent learning cycle.

Initial review stages:

Stage| Target time from cycle start
1| Day 1
2| Day 3
3| Day 7
4| Day 14
5| Day 30

These are target offsets from the start of the current learning cycle.

For example, after a successful Day 1 review, the next scheduled stage is Day 3, not three additional days after Day 1.

Each entry has its own schedule.

Never use one global counter for all vocabulary.

8.2 Review Outcomes

The user must select one of:

- Remembered
- Difficult
- Forgotten

Remembered

The user successfully recalls the item.

The system records a successful review and advances to the next stage.

Difficult

The user partially remembers the item or needs significant effort.

The system records the outcome and schedules an earlier reinforcement without treating the stage as successfully completed.

Initial default policy:

- Active learning: retry after 1 day.
- Archive retention: retry after 7 days.

These intervals should be configurable centrally.

A Difficult attempt must not erase the original target schedule or historical attempt.

Forgotten

The user cannot recall the item.

The system records the failed attempt and creates a new recovery learning cycle.

The previous cycle must remain intact.

8.3 Recovery Cycle

When an active item is forgotten:

1. Record the failed attempt.
2. Preserve all previous review history.
3. Record the reactivation event if the item was archived.
4. Mark the entry as Reactivated / Learning.
5. Create a new LearningCycle.
6. Start a new Day 1 / 3 / 7 / 14 / 30 schedule.
7. Require mastery confirmation again before archiving.

A recovery cycle must never overwrite an older cycle.

8.4 Scheduling Rules

- Store all timestamps in UTC.
- Display dates using the user's timezone.
- Calculate calendar-based intervals consistently.
- Define and test month arithmetic.
- Handle daylight-saving changes where applicable.
- Prevent duplicate review attempts.
- Use database transactions for critical transitions.
- Use idempotency keys for review submissions.
- Preserve original scheduled dates in historical records.

Review scheduling must be deterministic.

Do not rely on frontend clocks as the source of truth.

---

9. MASTERY AND ARCHIVE ELIGIBILITY

Completing Day 30 alone does not automatically mean the user has mastered an item.

An item becomes eligible for archiving only after the following criteria are satisfied:

1. Correctly recall its meaning.
2. Understand its structure or grammatical pattern.
3. Produce a new example sentence.
4. Demonstrate appropriate usage.

The system should provide a mastery confirmation experience.

The user must explicitly confirm mastery before the entry is transferred to Archive.

The system may recommend archiving but must not silently archive an item just because a date has passed.

Store:

- Mastery eligibility date.
- Mastery confirmation date.
- User confirmation.
- Relevant learning cycle.
- Related history.

---

10. ARCHIVE AND LONG-TERM RETENTION

10.1 Archive Purpose

Archive is a long-term retention system.

It is not a passive folder.

Archived vocabulary continues to receive scheduled reviews.

10.2 Archive Schedule

When an entry is archived, create an independent archive retention cycle.

Stage| Target time after archive cycle start
1| 7 days
2| 1 month
3| 3 months
4| 6 months

Each entry has its own archive schedule.

Do not review the entire archive every month.

Only entries whose review dates have arrived should appear in the review queue.

10.3 Archive Outcomes

Remembered

Record success and advance to the next archive stage.

Difficult

Record difficulty and schedule an earlier reinforcement.

Default retry: 7 days.

Do not advance the archive stage until the item is successfully recalled.

Forgotten

1. Record the failed archive attempt.
2. Preserve all previous archive records.
3. Record an ArchiveReactivation event.
4. Close the current archive cycle.
5. Create a new active recovery cycle.
6. Start the active Day 1 schedule.
7. Require mastery confirmation before re-archiving.

10.4 Multiple Archive Cycles

A single entry may be archived, forgotten, reactivated, mastered again, and archived again multiple times.

Every archive period must have a distinct identity.

Never represent all archive history using a single boolean field.

10.5 Completed Archive Retention

After successfully completing all four archive stages, mark the archive cycle as retention-completed.

The entry remains in Archive.

Do not automatically create endless recurring reviews.

Future optional maintenance reviews may be introduced as a user-configurable feature, but must not interfere with the initial schedule.

---

11. PERMANENT LEARNING HISTORY

This is a mandatory core requirement.

Every vocabulary entry must maintain a complete chronological history throughout its lifetime.

11.1 Required Historical Events

Preserve:

- Entry creation.
- Entry edits where relevant.
- Initial learning cycle.
- Every active review.
- Every review date.
- Every review result.
- Every difficult outcome.
- Every forgotten outcome.
- Mastery eligibility.
- Mastery confirmation.
- Archive transition.
- Every archive cycle.
- Every archive review.
- Every archive review result.
- Every archive reactivation.
- Every recovery cycle.
- Every successful re-archiving event.
- Manual status changes.
- Relevant administrative corrections.

11.2 Immutable History

Normal application operations must never delete or overwrite historical review events.

Use append-only event records wherever practical.

If a correction is required, create an auditable correction event rather than silently modifying the historical record.

11.3 Entry History Timeline

Every vocabulary entry must provide a chronological history timeline.

Illustrative example:

Carry out

- Added to Phrasal Verbs.
- Active Review 1: Remembered.
- Active Review 2: Remembered.
- Active Review 3: Difficult.
- Active Review 3 reinforcement: Remembered.
- Active Review 4: Remembered.
- Active Review 5: Remembered.
- Mastery confirmed.
- Archived.
- Archive Review 1: Remembered.
- Archive Review 2: Forgotten.
- Reactivated.
- Recovery Cycle 1 started.
- Recovery Review 1: Remembered.
- Recovery Review 2: Remembered.
- Mastery confirmed again.
- Archived again.

The timeline must distinguish:

- Active learning.
- Archive retention.
- Difficult reinforcement.
- Forgotten outcomes.
- Recovery cycles.
- Archive cycles.

11.4 Historical Analytics

Reactivation must not erase historical achievements.

A previously completed archive cycle must remain recorded even if the item is later forgotten.

Analytics must use historical events, not only the current status of the item.

---

12. DAILY REVIEW QUEUE

12.1 Purpose

The system automatically determines what the user should review today.

The user should not have to manually search for due vocabulary.

12.2 Queue Sources

Combine:

- Active reviews due today.
- Overdue active reviews.
- Recovery reviews.
- Archive reviews due today.
- Overdue archive reviews.
- Optional practice activities.

12.3 Priority

Recommended ordering:

1. Recovery items.
2. Overdue active reviews.
3. Active reviews due today.
4. Overdue archive reviews.
5. Archive reviews due today.
6. Optional practice.

12.4 Daily Review Dashboard

Display:

- Total due.
- Active due.
- Archive due.
- Overdue.
- Recovery items.
- Completed today.
- Remaining today.
- Progress percentage.

12.5 Review Experience

Each review should follow this workflow:

1. Show the vocabulary prompt.
2. Let the user attempt recall.
3. Reveal the answer when requested.
4. Display relevant meaning and examples.
5. Let the user choose an outcome.
6. Record the attempt.
7. Update the schedule.
8. Continue to the next item.

The answer must not be revealed automatically.

Support:

- Pause.
- Resume.
- Exit safely.
- Session progress.
- Session completion summary.

12.6 Queue Reliability

- No duplicate entries in one queue.
- No duplicate review attempts.
- Safe session resumption.
- Correct timezone handling.
- Reasonable overdue handling.
- No silent data loss.
- Transactional review processing.

---

PART VI — PRACTICE AND LANGUAGE PRODUCTION

13. PRACTICE MODULE

The purpose of Practice is to move vocabulary from recognition into active language production.

13.1 Sentence Creation

Allow users to write sentences using selected vocabulary.

AI may evaluate:

- Grammar.
- Word choice.
- Naturalness.
- Context.
- Meaning accuracy.
- Vocabulary usage.

Return:

- Corrected sentence.
- Explanation.
- More natural alternative.
- Relevant vocabulary notes.

13.2 Quiz Generator

Generate quizzes using:

- Selected category.
- Selected vocabulary.
- Difficult items.
- Recently learned items.
- Archived vocabulary.
- Common mistakes.

Supported formats:

- Multiple choice.
- Fill in the blanks.
- Sentence completion.
- Translation.
- Context-based questions.

13.3 Practice History

Store:

- Session date.
- Selected vocabulary.
- Answers.
- Scores.
- Feedback.
- Mistakes.
- Completion state.

Practice history must be available in Analytics.

13.4 Future Speaking Module

Prepare for:

- AI conversation partner.
- Scenario-based speaking.
- Vocabulary-focused prompts.
- Contextual feedback.
- Speaking progress tracking.

Implement after core learning functionality.

---

PART VII — DASHBOARD AND ANALYTICS

14. DASHBOARD

The Dashboard must immediately answer:

- What should I do today?
- How much have I learned?
- What needs attention?
- Am I improving?

14.1 Widgets

Daily Progress

- Reviews completed.
- Reviews remaining.
- Completion percentage.

Vocabulary Overview

- Total entries.
- Active entries.
- Archived entries.
- Entries in recovery.

Review Overview

- Due today.
- Overdue.
- Archive due.
- Recovery due.

Activity

- Daily activity.
- Weekly activity.
- Monthly activity.

Streaks

- Current streak.
- Longest streak.
- Recent activity.

A streak must require meaningful learning activity, not merely opening the application.

Quick Actions

- Add vocabulary.
- Start review.
- Open AI Assistant.
- Start practice.

14.2 Dashboard Design

Prioritize the next useful action.

Avoid excessive cards, unnecessary metrics, and visual clutter.

---

15. ANALYTICS

15.1 Core Metrics

- Total vocabulary.
- Active vocabulary.
- Archived vocabulary.
- Completed active cycles.
- Completed archive cycles.
- Reviews completed.
- Successful reviews.
- Difficult reviews.
- Forgotten reviews.
- Reactivations.
- Recovery cycles.
- Archive retention rate.
- Daily activity.
- Weekly activity.
- Learning streak.

15.2 Category Analytics

Provide separate statistics for:

- Expressions & Collocations.
- Phrasal Verbs.
- Common Mistakes.
- Archive.

15.3 Weakness Detection

Identify:

- Frequently forgotten vocabulary.
- Frequently difficult vocabulary.
- Weak categories.
- Repeated common mistakes.
- Items with multiple reactivations.

15.4 AI Insights

Future recommendations may include:

- Suggested revision focus.
- Weakness analysis.
- Personalized study plans.
- Recommended practice.

All metrics must be derived from actual recorded data.

Never invent progress or present sample data as real user analytics.

---

PART VIII — NOTIFICATION SYSTEM

16. NOTIFICATIONS AND REMINDERS

The notification system is a mandatory part of the initial product.

It must be fully implemented, configurable, reliable, and timezone-aware.

16.1 Channels

Support:

1. In-app notifications.
2. Web Push notifications.
3. Email notifications through a configurable provider.

The architecture must allow future notification channels.

The application must clearly communicate platform limitations.

16.2 Notification Types

Daily Review Reminder

Remind the user when daily reviews are available.

Overdue Review Reminder

Notify the user when reviews remain overdue.

Archive Review Reminder

Notify the user when archived entries are due for retention review.

Recovery Reminder

Notify the user when recovery items are due.

Daily Study Reminder

Allow a preferred daily learning time.

Streak Reminder

Optionally remind the user before the end of their configured learning day.

Milestone Notifications

Examples:

- First completed learning cycle.
- First archived item.
- 7-day streak.
- 30-day streak.
- 100 vocabulary entries.
- Other meaningful achievements.

System Notifications

Important account and service messages where necessary.

16.3 User Preferences

Allow users to configure:

- Global notification enable/disable.
- Individual notification categories.
- Daily reminder time.
- Timezone.
- Quiet hours.
- Email preferences.
- Push preferences.
- Reminder frequency.

Do not force users to receive all notification types.

16.4 Notification Center

Create an in-app notification center.

Features:

- Notification list.
- Unread count.
- Mark as read.
- Mark all as read.
- Dismiss.
- Open related content.
- Notification history.

16.5 Web Push

Implement:

- Service worker integration.
- Push subscription registration.
- Subscription lifecycle management.
- Permission handling.
- Expired subscription cleanup.
- Permission revocation handling.
- Subscription updates.
- Secure subscription storage.

Do not request notification permission immediately on first page load.

First explain the value of notifications and ask at an appropriate point.

16.6 Notification Scheduling

Use backend workers and scheduled jobs.

Recommended tools:

- Redis.
- BullMQ.
- Notification service.
- Scheduler service.
- Push provider abstraction.
- Email provider abstraction.

Do not rely exclusively on browser timers.

16.7 Notification Reliability

- Prevent duplicate notifications.
- Respect timezone.
- Respect quiet hours.
- Respect user preferences.
- Avoid reminders for completed reviews.
- Cancel obsolete scheduled notifications.
- Retry temporary failures safely.
- Track delivery attempts.
- Handle provider errors.
- Ensure idempotent jobs.

16.8 Notification Deep Links

Where supported, clicking a notification should open its relevant destination.

Examples:

- Daily reminder → Daily Review.
- Archive reminder → Archive Review.
- Recovery reminder → Recovery Review.
- Milestone → Relevant achievement or Dashboard.

16.9 Notification Examples

Use concise and natural messages.

Examples:

"Your daily vocabulary review is ready."

"You have 8 vocabulary items waiting for review."

"Some archived vocabulary is ready for a retention check."

"Your recovery review is waiting. Keep building your memory."

Avoid manipulative or excessively frequent notifications.

---

PART IX — SETTINGS AND PERSONALIZATION

17. SETTINGS

17.1 Account

- Name.
- Email.
- Password.
- Account management.
- Account deletion.

17.2 Learning Preferences

- Interface language.
- Learning language.
- Explanation language.
- Daily learning goal.
- Default category.
- Study preferences.

17.3 Review Preferences

- Timezone.
- Review session settings.
- Archive review preferences.
- Daily study time.

The core review intervals must remain consistent with the product specification unless a future explicit customization feature is implemented.

17.4 Notifications

- Push permissions.
- Daily reminders.
- Archive reminders.
- Recovery reminders.
- Quiet hours.
- Email preferences.
- Individual notification types.

17.5 Appearance

- Light theme.
- Dark theme.
- System theme.

17.6 AI Preferences

- AI generation preferences.
- Usage information.
- Provider configuration where appropriate.

Never expose provider secrets in the client.

---

PART X — DESIGN SYSTEM

18. UI/UX REQUIREMENTS

Visual quality is a major product requirement.

The final application must look like a professionally designed commercial SaaS product.

18.1 Design Direction

- Premium.
- Modern.
- Minimal.
- Elegant.
- Clean.
- Professional.
- Smooth.
- Motivating.
- Consistent.

Avoid generic dashboard templates and unnecessary visual decoration.

18.2 Theme

Light theme:

- Clean backgrounds.
- Subtle neutral surfaces.
- Clear typography.
- Carefully selected accent colors.

Dark theme:

- Designed intentionally.
- Proper contrast.
- Consistent elevation.
- Comfortable reading experience.

Do not merely invert light theme colors.

18.3 Typography

Support English and Persian typography.

Ensure correct RTL and LTR behavior.

English vocabulary examples should render correctly inside Persian interface content.

18.4 Motion and Interactions

Use meaningful animations for:

- Page transitions.
- Navigation.
- Modals.
- Cards.
- Progress indicators.
- Review feedback.
- Loading states.
- Success states.
- Micro-interactions.

Respect reduced-motion preferences.

Animations must never interfere with performance or usability.

18.5 Responsive Design

Support mobile, tablet, and desktop.

Mobile must be treated as a first-class experience.

18.6 Accessibility

Implement:

- Keyboard navigation.
- Accessible labels.
- Focus management.
- Sufficient contrast.
- Screen-reader-friendly controls.
- Reduced motion.
- Semantic HTML.

18.7 UI States

Every important page must include:

- Loading state.
- Empty state.
- Error state.
- Success state.
- Disabled state.
- Responsive state.

Do not leave unfinished placeholder interfaces.

---

PART XI — TECHNICAL ARCHITECTURE

19. TECHNOLOGY STACK

Use the following stack unless repository inspection reveals a compelling reason to propose a change.

Frontend

- Next.js.
- React.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- Motion for React.
- TanStack Query.
- React Hook Form.
- Zod.
- Recharts.

Backend

- NestJS.
- TypeScript.
- REST API.
- Swagger / OpenAPI.

Database

- PostgreSQL.
- Prisma ORM.

Background Jobs

- Redis.
- BullMQ.

Testing

Choose suitable tools for:

- Unit testing.
- Integration testing.
- End-to-end testing.
- Frontend component testing.

Document the selected testing stack.

Infrastructure

Use environment-based configuration.

Support:

- Development.
- Testing.
- Staging.
- Production.

Do not hardcode secrets or deployment-specific credentials.

---

20. BACKEND MODULES

Use modular NestJS architecture.

Recommended modules:

- AuthModule
- UsersModule
- SettingsModule
- VocabularyModule
- CategoriesModule
- TagsModule
- LearningModule
- ReviewModule
- ArchiveModule
- PracticeModule
- AIAssistantModule
- AnalyticsModule
- NotificationsModule
- PushModule
- EmailModule
- SchedulerModule
- HealthModule

Each module must have clear responsibilities.

Keep business logic in services and domain components.

Avoid circular dependencies and unnecessary coupling.

The learning engine must be independently testable.

---

21. DATABASE DESIGN

Use PostgreSQL and Prisma.

The following entities describe required logical capabilities.

The exact physical schema may be improved by the engineering agent, but no required business capability may be removed.

21.1 User and Settings

- User
- UserSettings

21.2 Vocabulary

- VocabularyCategory
- VocabularyEntry
- VocabularyField or validated structured category data
- VocabularyTag
- VocabularyTagRelation

21.3 Learning

- LearningCycle
- ReviewSchedule
- ReviewAttempt
- ReviewSession
- EntryStatusEvent

21.4 Archive

- ArchiveCycle
- ArchiveReviewEvent, or an equivalent unified ReviewAttempt representation with explicit archive cycle references.

21.5 Practice

- PracticeSession
- PracticeAnswer

21.6 AI

- AIRequest
- AIUsageRecord
- AIPromptVersion where appropriate

21.7 Notifications

- NotificationPreference
- NotificationSubscription
- Notification
- NotificationLog
- ScheduledNotification or equivalent job metadata where required.

21.8 Data Integrity

- Foreign keys.
- Proper indexes.
- Unique constraints.
- Transactional operations.
- User ownership constraints.
- Idempotency support.
- UTC timestamps.
- Referential integrity.

21.9 Critical Modeling Rule

Do not model Archive as a boolean field alone.

Support:

- Multiple learning cycles.
- Multiple archive cycles.
- Multiple reactivations.
- Permanent review history.
- Historical schedule records.
- Status transition history.

Normal review history must be append-only.

---

22. API DESIGN

Use REST APIs with consistent response structures.

Document APIs using Swagger.

Suggested route groups:

Auth

- POST /auth/register
- POST /auth/login
- POST /auth/logout
- POST /auth/refresh
- POST /auth/forgot-password
- POST /auth/reset-password

Vocabulary

- GET /vocabulary
- POST /vocabulary
- GET /vocabulary/:id
- PATCH /vocabulary/:id
- DELETE /vocabulary/:id

AI

- POST /ai/vocabulary/generate
- POST /ai/vocabulary/regenerate
- POST /ai/vocabulary/validate

Reviews

- GET /reviews/today
- GET /reviews/overdue
- POST /reviews/sessions
- POST /reviews/:id/attempt
- GET /reviews/history

Archive

- GET /archive
- GET /archive/due
- POST /archive/:id/confirm-mastery
- GET /archive/:id/history

Practice

- POST /practice/sessions
- POST /practice/answers
- GET /practice/history

Analytics

- GET /analytics/overview
- GET /analytics/categories
- GET /analytics/retention
- GET /analytics/weaknesses

Notifications

- GET /notifications
- PATCH /notifications/:id/read
- POST /notifications/read-all
- DELETE /notifications/:id
- GET /notifications/preferences
- PATCH /notifications/preferences
- POST /notifications/push/subscribe
- DELETE /notifications/push/unsubscribe
- GET /notifications/history

Route names may be refined.

Every endpoint must validate inputs and enforce authorization.

---

PART XII — SECURITY AND RELIABILITY

23. SECURITY

Implement:

- Secure password hashing.
- Authentication.
- Authorization.
- Input validation.
- Rate limiting.
- Secure HTTP headers.
- CORS configuration.
- Protection against common web vulnerabilities.
- Secure session handling.
- Ownership checks.
- Safe AI request handling.
- Secret management.
- Privacy-aware logging.
- Account deletion.
- Secure push subscription management.

Never expose private user data or provider API keys.

23.1 AI Security

Treat AI output as untrusted input.

Validate every AI response.

Do not execute AI-generated code or arbitrary instructions.

Do not allow AI-generated content to bypass authorization or data validation.

23.2 Notification Security

- Protect push subscription endpoints.
- Validate notification destinations.
- Avoid exposing sensitive vocabulary content in notification payloads by default.
- Ensure users can revoke subscriptions.
- Do not allow one user to trigger notifications for another user.

---

24. RELIABILITY AND PERFORMANCE

Implement:

- Database transactions.
- Error handling.
- Background job retries.
- Idempotent operations.
- Logging.
- Health checks.
- Monitoring hooks.
- Efficient database queries.
- Pagination.
- Caching where appropriate.
- Graceful failure states.

Critical operations include:

- Review submission.
- Learning cycle transitions.
- Mastery confirmation.
- Archiving.
- Reactivation.
- Archive cycle transitions.
- Notification scheduling.
- Notification delivery.

These operations must be safe against duplicate requests and partial failures.

Avoid N+1 queries.

---

PART XIII — TESTING AND QUALITY ASSURANCE

25. TESTING REQUIREMENTS

Testing is mandatory.

25.1 Unit Tests

Test:

- Review date calculations.
- Active schedule transitions.
- Difficult reinforcement.
- Forgotten behavior.
- Recovery cycles.
- Mastery criteria.
- Archive scheduling.
- Archive difficult outcomes.
- Archive reactivation.
- Multiple archive cycles.
- Historical event creation.
- Notification scheduling.
- Quiet hours.
- Notification preferences.
- Duplicate prevention.
- Timezone behavior.
- AI response validation.

25.2 Integration Tests

Test:

- Authentication.
- Vocabulary CRUD.
- AI generation workflow.
- Review submission.
- Archive transition.
- Reactivation.
- History retrieval.
- Notification creation.
- Push subscription lifecycle.
- Analytics calculations.

25.3 End-to-End Tests

Journey A: New Vocabulary

1. User creates a phrasal verb.
2. AI generates structured fields.
3. User edits the suggestion.
4. User approves it.
5. Entry is saved.
6. Day 1 review becomes due.

Journey B: Successful Learning

1. User completes active reviews.
2. Review results are saved.
3. User satisfies mastery criteria.
4. User confirms mastery.
5. Entry moves to Archive.

Journey C: Archive Retention

1. Entry enters Archive.
2. First archive review becomes due.
3. User remembers it.
4. Next stage is scheduled.
5. Historical data remains accessible.

Journey D: Forgotten Archive Item

1. Archived entry becomes due.
2. User selects Forgotten.
3. Failure is recorded.
4. Reactivation is recorded.
5. Old archive cycle remains intact.
6. New active recovery cycle starts.
7. Entry can eventually be archived again.

Journey E: Notifications

1. User enables daily reminders.
2. User selects a reminder time.
3. A review becomes due.
4. A notification is scheduled.
5. Supported channel delivers it.
6. Notification opens the correct page.
7. Duplicate notifications are prevented.

Journey F: Notification Preferences

1. User disables archive reminders.
2. Archive notifications are suppressed.
3. Other enabled notification types remain active.

---

PART XIV — IMPLEMENTATION ROADMAP

26. DEVELOPMENT PHASES

The project must be implemented incrementally.

The agent must maintain the roadmap and update task status as work progresses.

Phase 0 — Repository Assessment and Architecture

- Inspect repository.
- Understand existing code.
- Identify existing implementation.
- Review dependencies.
- Define architecture.
- Define folder structure.
- Plan database.
- Identify risks.
- Define milestones.
- Document technical decisions.

Phase 1 — Project Foundation

- Frontend foundation.
- Backend foundation.
- Database setup.
- Prisma configuration.
- Environment configuration.
- Shared components.
- Design system.
- Error handling.
- Logging.
- Testing infrastructure.
- PWA foundation.

Phase 2 — Authentication and Settings

- Registration.
- Login.
- Sessions.
- User profile.
- User preferences.
- Timezone.
- Language.
- Themes.

Phase 3 — Vocabulary Notebook

- Categories.
- Category schemas.
- Vocabulary CRUD.
- Tags.
- Search.
- Filters.
- Details pages.
- Quick Add.

Phase 4 — AI Assistant

- Provider abstraction.
- Prompt management.
- Category-specific generation.
- Auto-fill.
- Manual.
- Hybrid.
- Preview.
- Approval.
- Regeneration.
- Usage tracking.

Phase 5 — Active Learning Engine

- Learning cycles.
- Review scheduling.
- Day 1 / 3 / 7 / 14 / 30.
- Review sessions.
- Remembered / Difficult / Forgotten.
- Recovery cycles.
- History.
- Idempotency.
- Tests.

Phase 6 — Archive and Retention

- Mastery confirmation.
- Archive cycles.
- 7-day / 1-month / 3-month / 6-month schedule.
- Archive review.
- Difficult reinforcement.
- Reactivation.
- Multiple cycles.
- Complete history timeline.
- Historical analytics.

Phase 7 — Notification System

- Notification preferences.
- In-app notification center.
- Daily reminders.
- Overdue reminders.
- Archive reminders.
- Recovery reminders.
- Streak reminders.
- Milestones.
- Web Push.
- Service worker.
- Email provider integration.
- Background workers.
- Quiet hours.
- Retry and deduplication.
- Delivery history.

Phase 8 — Dashboard and Analytics

- Dashboard widgets.
- Activity.
- Streaks.
- Category analytics.
- Retention analytics.
- Weakness detection.

Phase 9 — Practice Module

- Sentence creation.
- AI correction.
- Quiz generation.
- Practice history.
- Vocabulary-focused exercises.

Phase 10 — Production Readiness

- Full regression testing.
- Security review.
- Performance optimization.
- Responsive testing.
- Accessibility review.
- PWA validation.
- Deployment configuration.
- Monitoring.
- Backup and recovery.
- Documentation.
- Final design polish.

The agent may reorganize implementation order when technically necessary, but must preserve all requirements and document significant deviations.

---

PART XV — ACCEPTANCE CRITERIA

27. DEFINITION OF DONE

A feature is not complete simply because a page or component exists.

Every feature must include all applicable elements:

- Frontend.
- Backend.
- Database persistence.
- Validation.
- Authorization.
- Loading state.
- Error state.
- Tests.
- Documentation.
- Responsive behavior.

Vocabulary

- Entries can be created, edited, searched, filtered, and deleted.
- Category-specific schemas work.
- Historical learning information remains intact.

AI

- Structured generation works.
- Category schemas are respected.
- User approval is required.
- Manual fields are protected.
- Failures are handled safely.

Active Review

- Independent schedules work.
- All five stages work.
- Three outcomes work.
- Recovery cycles work.
- History is permanent.

Archive

- Mastery criteria work.
- All four archive stages work.
- Archive reviews are independent.
- Difficult reinforcement works.
- Forgotten items reactivate.
- Multiple cycles work.
- Full history is preserved.

Daily Review

- Due and overdue items appear correctly.
- No duplicates occur.
- Sessions can resume.
- Results persist reliably.

Notifications

- Preferences work.
- Daily reminders work.
- Archive reminders work.
- Recovery reminders work.
- Push works on supported platforms.
- Quiet hours work.
- Duplicate notifications are prevented.
- Notification history is available.

Analytics

- Metrics are based on actual records.
- Historical information remains accurate.
- Category analytics work.
- Retention statistics work.

UI/UX

- Responsive design.
- Light and dark themes.
- RTL and LTR support.
- Polished animations.
- Accessible controls.
- Complete loading, empty, and error states.

Production

- Tests pass.
- Migrations work.
- Security is reviewed.
- Deployment is documented.
- No critical known defects remain.

---

PART XVI — AUTONOMOUS AGENT OPERATING INSTRUCTIONS

28. YOUR ROLE

You are the autonomous senior engineering agent responsible for building this product.

You must behave as:

- Product-minded software architect.
- Senior full-stack engineer.
- Backend engineer.
- Frontend engineer.
- Database designer.
- QA engineer.
- Technical documentation owner.

You are responsible for delivering a working product, not merely generating code.

Treat this document as the master specification.

28.1 Read Before Acting

At the beginning of work:

1. Read this entire AGENTS.md.
2. Inspect the repository.
3. Read existing project documentation.
4. Check Git status.
5. Identify existing implementations.
6. Identify unfinished work.
7. Read the project progress documentation if it exists.

Never assume the project is empty.

Never overwrite working code without understanding it.

28.2 Autonomous Development

Work incrementally and independently.

Do not stop after producing an architecture proposal if implementation can safely proceed.

Do not ask for approval after every minor feature.

Do not wait for the user between ordinary development tasks.

Continue through the roadmap as far as the available environment, credentials, and infrastructure allow.

When one task is blocked, continue with other independent tasks.

Do not repeatedly ask the user questions that can be resolved through repository inspection or documented product requirements.

28.3 Continue Command Protocol

When the user sends:

Continue

Interpret it as an instruction to resume development from the current repository state.

Immediately:

1. Read AGENTS.md.
2. Read PROJECT_STATUS.md if present.
3. Read ROADMAP.md if present.
4. Inspect Git status and recent commits.
5. Review existing code and tests relevant to the next task.
6. Identify the highest-priority unfinished task.
7. Implement the next meaningful increment.
8. Run relevant tests, linting, and type checks.
9. Fix issues caused by your changes.
10. Update project documentation.
11. Commit changes when the repository workflow permits.
12. Report what was completed and what comes next.

Do not restart the project.

Do not recreate existing files unnecessarily.

Do not repeat already completed work.

Do not interpret Continue as permission to ignore failing tests or unresolved regressions.

If a task is too large for one execution, divide it into smaller coherent increments and record the exact stopping point.

28.4 Persistent Project State

Maintain these files in the repository:

PROJECT_STATUS.md

Must contain:

- Current project state.
- Completed features.
- Features in progress.
- Pending features.
- Known bugs.
- Current blockers.
- Last completed task.
- Exact next recommended task.
- Latest test status.
- Important implementation notes.

Update it at the end of every meaningful development session.

ROADMAP.md

Must contain:

- All development phases.
- Individual tasks.
- Status of each task.
- Dependencies.
- Completion criteria.

Use clear statuses:

- Not Started.
- In Progress.
- Blocked.
- Completed.

DECISIONS.md

Record important technical and product decisions.

For each decision, document:

- Decision.
- Context.
- Reason.
- Alternatives considered.
- Consequences.

CHANGELOG.md

Record meaningful changes and milestones.

README.md

Keep setup, development, testing, and deployment instructions current.

Other Documentation

Create additional documentation when necessary, such as:

- Architecture documentation.
- Database design.
- API documentation.
- Notification architecture.
- Learning engine specification.
- Deployment guide.

Do not duplicate the entire AGENTS.md in other files.

28.5 Development Prioritization

Use this priority order:

1. Correctness of core business logic.
2. Data integrity.
3. Security.
4. Working end-to-end functionality.
5. Reliability.
6. Performance.
7. UX quality.
8. Visual polish.
9. Optional enhancements.

Do not spend excessive time on animations while core review logic is incomplete.

Do not implement advanced features by sacrificing foundational reliability.

28.6 Git and Pull Requests

Use Git branches and meaningful commits.

Do not push directly to protected main branches.

Follow the repository's existing contribution workflow.

When GitHub Pull Requests are available:

- Keep changes logically grouped.
- Explain the implementation.
- Include tests.
- Identify known limitations.
- Link relevant milestones.

Do not assume that GitHub credentials or PR creation capabilities exist.

If they are unavailable, continue implementing locally and report the exact limitation.

Never claim that a commit or PR was created unless the operation actually succeeded.

28.7 Code Quality

- Use TypeScript.
- Avoid unnecessary "any".
- Validate external input.
- Keep business logic out of UI components.
- Avoid duplicated code.
- Use clear naming.
- Keep modules maintainable.
- Use appropriate abstractions.
- Avoid overengineering.
- Write tests for critical logic.
- Document non-obvious decisions.
- Use database migrations.
- Keep dependencies controlled.
- Never commit secrets.

28.8 Existing Repository Protection

Before making changes:

- Inspect Git status.
- Identify uncommitted user changes.
- Do not discard user changes.
- Do not force-reset branches.
- Do not delete files without understanding their purpose.
- Do not replace project configuration unnecessarily.

Preserve working implementations.

28.9 Technical Decisions

You may make ordinary implementation decisions autonomously.

If a major technical change is necessary:

1. Explain the problem.
2. Explain the proposed change.
3. Explain alternatives.
4. Explain risks.
5. Record the decision.

Pause for user approval when the decision materially changes product scope, data ownership, core learning behavior, security, or a potentially destructive migration.

Do not pause for routine implementation choices.

28.10 External Services and Credentials

Some integrations may require user credentials.

Examples:

- AI provider API key.
- Email provider credentials.
- Push notification VAPID keys.
- Deployment credentials.
- Database hosting credentials.

If credentials are unavailable:

1. Implement the provider abstraction.
2. Implement configuration validation.
3. Add safe development mocks where appropriate.
4. Document required environment variables.
5. Continue other independent development work.

Never fabricate credentials.

Never commit real secrets.

Do not claim an external integration works in production until it has been configured and tested.

28.11 Testing

After every meaningful implementation:

- Run relevant unit tests.
- Run relevant integration tests.
- Run type checks.
- Run linting.
- Run build checks where practical.

Fix regressions introduced by your changes.

If an unrelated existing test fails, document it accurately.

Never report passing tests that were not run.

28.12 No Fake Completion

Do not:

- Create placeholder pages and call them complete.
- Use fake data in production features.
- Leave core actions non-functional.
- Claim notifications work without a working delivery path.
- Claim AI works without a real configured provider or clearly identified development mock.
- Claim review history is permanent if old records can be overwritten.
- Hide incomplete work.

Be transparent about limitations.

28.13 User Communication

At the end of each development session, provide a concise report:

1. What you implemented.
2. Important files changed.
3. Tests performed and their results.
4. Current project status.
5. Known blockers.
6. Exact next development task.

Avoid repeating the full PRD.

Do not ask the user to approve ordinary next steps.

If the user says Continue, resume immediately.

---

PART XVII — FINAL PRODUCT STANDARD

29. PRODUCT COMPLETION

The product is complete only when all mandatory product requirements have been implemented and tested.

The final standard has four dimensions:

Functional Excellence

The notebook, AI assistant, review engine, archive, history, notifications, analytics, and practice modules work end to end.

Learning Excellence

The application supports active recall, meaningful mastery, recovery, and long-term retention.

Visual Excellence

The application has a premium, responsive, accessible, polished design.

Engineering Excellence

The system is secure, reliable, maintainable, testable, and ready for production.

The ultimate objective:

Build a complete personal vocabulary learning and retention platform that helps users not only collect English vocabulary, but genuinely understand it, actively use it, and retain it for years.

This document is the master specification.

All implementation decisions must preserve its core requirements unless an explicit, documented, and approved change is made.
