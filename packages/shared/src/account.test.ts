import { describe, expect, it } from 'vitest';
import { isValidTimezone, loginSchema, signUpSchema, updateSettingsSchema } from './account.js';

describe('account schemas', () => {
  it('normalises email and enforces the password length policy', () => {
    expect(signUpSchema.parse({ email: '  Me@Example.COM ', password: 'x'.repeat(10) }).email).toBe('me@example.com');
    expect(signUpSchema.safeParse({ email: 'me@example.com', password: 'x'.repeat(9) }).success).toBe(false);
    expect(signUpSchema.safeParse({ email: 'me@example.com', password: 'x'.repeat(129) }).success).toBe(false);
    // Login does not apply the creation policy.
    expect(loginSchema.safeParse({ email: 'me@example.com', password: 'short' }).success).toBe(true);
  });

  it('validates IANA timezones', () => {
    expect(isValidTimezone('Asia/Tehran')).toBe(true);
    expect(isValidTimezone('Mars/Base')).toBe(false);
  });

  it('accepts partial settings, rejects unknown keys and half-set quiet hours', () => {
    expect(updateSettingsSchema.safeParse({ theme: 'dark' }).success).toBe(true);
    expect(updateSettingsSchema.safeParse({ admin: true }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ quietHoursStart: '22:00' }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ quietHoursStart: '22:00', quietHoursEnd: '07:00' }).success).toBe(true);
    expect(updateSettingsSchema.safeParse({ dailyStudyTime: '24:00' }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ explanationLanguage: 'fa' }).success).toBe(true);
  });
});
