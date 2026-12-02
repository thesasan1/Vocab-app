import { z } from 'zod';
import { reminderDaysSchema } from './notifications.js';

/** Shared request schemas for authentication, profile and settings (AGENTS.md §4, §17). */

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254);

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`);

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z.string().min(1).max(64).refine(isValidTimezone, 'Unknown timezone');

const nameSchema = z.string().trim().min(1).max(80);

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: nameSchema.optional(),
  timezone: timezoneSchema.optional(),
  /** The language the learner chose before signing up; used for their emails and the app. */
  interfaceLanguage: z.enum(['en', 'fa']).optional(),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  // Do not apply the length policy at login: it would leak policy changes and block old passwords.
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const tokenSchema = z.object({ token: z.string().min(16).max(256) });

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().min(16).max(256),
  password: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX),
  newPassword: passwordSchema,
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(PASSWORD_MAX),
  confirm: z.literal('DELETE'),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(16).max(256).optional() }).default({});

export const updateProfileSchema = z.object({ name: nameSchema.nullable() }).partial().strict();

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
const lang = z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/, 'Use a language code such as en or fa');

export const THEMES = ['light', 'dark', 'system'] as const;

export const updateSettingsSchema = z
  .object({
    timezone: timezoneSchema,
    interfaceLanguage: lang,
    learningLanguage: lang,
    explanationLanguage: lang,
    dailyGoal: z.number().int().min(1).max(500),
    defaultCategory: z.enum(['expressions', 'phrasal_verbs', 'common_mistakes']).nullable(),
    theme: z.enum(THEMES),
    dailyStudyTime: hhmm.nullable(),
    quietHoursStart: hhmm.nullable(),
    quietHoursEnd: hhmm.nullable(),
    notificationsEnabled: z.boolean(),
    reminderDays: reminderDaysSchema,
    automationLevel: z.enum(['assisted', 'smart', 'auto']),
    /** Every field confidence must reach this for "smart" grouping and "auto" saving (D-052). */
    autoSaveConfidence: z.number().min(0.7).max(0.99),
  })
  .partial()
  .strict()
  .refine((s) => (s.quietHoursStart === undefined) === (s.quietHoursEnd === undefined), {
    message: 'Set quiet hours start and end together',
    path: ['quietHoursEnd'],
  });
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
