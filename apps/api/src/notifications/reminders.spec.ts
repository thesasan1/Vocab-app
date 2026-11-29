import { dailyReminderDue, dailyReminderText, inQuietHours, localClock } from './reminders';

const base = { notificationsEnabled: true, dailyStudyTime: '19:00', quietHoursStart: null, quietHoursEnd: null, timezone: 'Asia/Tehran' };

describe('reminder rules', () => {
  it('reads the local clock in the user’s time zone', () => {
    expect(localClock(new Date('2026-11-29T15:45:00Z'), 'Asia/Tehran')).toEqual({ date: '2026-11-29', minutes: 19 * 60 + 15 });
    expect(localClock(new Date('2026-11-29T23:30:00Z'), 'Asia/Tehran').date).toBe('2026-11-30');
  });

  it('is due after the reminder time, once a day', () => {
    expect(dailyReminderDue(base, new Date('2026-11-29T15:00:00Z')).due).toBe(false); // 18:30 local
    expect(dailyReminderDue(base, new Date('2026-11-29T15:31:00Z'))).toEqual({ due: true, localDate: '2026-11-29' }); // 19:01
  });

  it('respects the switch and a missing time', () => {
    expect(dailyReminderDue({ ...base, notificationsEnabled: false }, new Date('2026-11-29T16:00:00Z')).due).toBe(false);
    expect(dailyReminderDue({ ...base, dailyStudyTime: null }, new Date('2026-11-29T16:00:00Z')).due).toBe(false);
  });

  it('holds reminders during quiet hours, including ones that wrap midnight', () => {
    expect(inQuietHours(23 * 60 + 30, '23:00', '07:00')).toBe(true);
    expect(inQuietHours(6 * 60 + 59, '23:00', '07:00')).toBe(true);
    expect(inQuietHours(7 * 60, '23:00', '07:00')).toBe(false);
    expect(inQuietHours(13 * 60, '12:00', '14:00')).toBe(true);
    const q = { ...base, dailyStudyTime: '18:00', quietHoursStart: '18:00', quietHoursEnd: '20:00' };
    expect(dailyReminderDue(q, new Date('2026-11-29T15:00:00Z')).due).toBe(false); // 18:30 local, quiet
    expect(dailyReminderDue(q, new Date('2026-11-29T16:31:00Z')).due).toBe(true); // 20:01 local
  });

  it('writes the reminder in the user’s language', () => {
    expect(dailyReminderText('en', 3).body).toBe('3 items are waiting. A few minutes is enough.');
    expect(dailyReminderText('fa', 3).body).toContain('۳');
  });
});
