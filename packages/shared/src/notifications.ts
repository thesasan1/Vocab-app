import { z } from 'zod';

/** Notification types a user can configure (D-043). System messages are always shown in the app. */
export const NOTIFICATION_TYPES = ['daily_review', 'overdue_review', 'recovery_review', 'archive_review', 'streak', 'milestone', 'daily_study'] as const;
export type NotificationTypeKey = (typeof NOTIFICATION_TYPES)[number];

export interface ChannelPrefs {
  inApp: boolean;
  push: boolean;
  email: boolean;
}

/**
 * Defaults when the user hasn't chosen: everything in the app and by push,
 * email off (opt in), and the "nothing due, add a word" nudge off.
 */
export const DEFAULT_CHANNEL_PREFS: Record<NotificationTypeKey, ChannelPrefs> = {
  daily_review: { inApp: true, push: true, email: false },
  overdue_review: { inApp: true, push: true, email: false },
  recovery_review: { inApp: true, push: true, email: false },
  archive_review: { inApp: true, push: true, email: false },
  streak: { inApp: true, push: true, email: false },
  milestone: { inApp: true, push: true, email: false },
  daily_study: { inApp: false, push: false, email: false },
};

export const notificationPreferencesSchema = z
  .object({
    types: z
      .array(z.object({ type: z.enum(NOTIFICATION_TYPES), inApp: z.boolean(), push: z.boolean(), email: z.boolean() }).strict())
      .max(NOTIFICATION_TYPES.length)
      .refine((xs) => new Set(xs.map((x) => x.type)).size === xs.length, { message: 'Each type at most once' }),
  })
  .strict();
export type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;

/** Weekdays (0 = Sunday … 6 = Saturday, in the user's time zone) on which reminders are sent. */
export const reminderDaysSchema = z
  .array(z.number().int().min(0).max(6))
  .max(7)
  .refine((xs) => new Set(xs).size === xs.length, { message: 'Each day at most once' });
