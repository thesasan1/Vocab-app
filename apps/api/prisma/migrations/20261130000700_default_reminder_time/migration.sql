-- Daily review reminders are on by default at 20:00 local time (D-032).
ALTER TABLE "UserSettings" ALTER COLUMN "dailyStudyTime" SET DEFAULT '20:00';
UPDATE "UserSettings" SET "dailyStudyTime" = '20:00' WHERE "dailyStudyTime" IS NULL;
