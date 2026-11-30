-- Reminder weekdays per user (D-043). Existing users keep every day.
ALTER TABLE "UserSettings" ADD COLUMN "reminderDays" INTEGER[] DEFAULT ARRAY[0, 1, 2, 3, 4, 5, 6]::INTEGER[];
