import {
  dailyReminderDue,
  dailyReminderText,
  inQuietHours,
  localClock,
  milestoneText,
  overdueReminderText,
  pickReviewReminder,
  reachedMilestones,
  reminderSlots,
  reviewReminderText,
  streakReminderText,
} from './reminders';

const base = { notificationsEnabled: true, dailyStudyTime: '19:00', quietHoursStart: null, quietHoursEnd: null, timezone: 'Asia/Tehran' };

describe('reminder rules', () => {
  it('reads the local clock in the user’s time zone', () => {
    expect(localClock(new Date('2026-11-29T15:45:00Z'), 'Asia/Tehran')).toEqual({ date: '2026-11-29', minutes: 19 * 60 + 15, weekday: 0 });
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

  it('opens the overdue slot three hours after the daily reminder and the streak slot at 21:00', () => {
    const at = (h: string) => reminderSlots(base, new Date(`2026-11-30T${h}:00+03:30`)); // Monday
    expect(at('18:59')).toMatchObject({ daily: false, overdue: false, streak: false });
    expect(at('19:00')).toMatchObject({ daily: true, overdue: false, streak: false });
    expect(at('21:59')).toMatchObject({ daily: true, overdue: false, streak: true });
    expect(at('22:00')).toMatchObject({ daily: true, overdue: true, streak: true });
    // A late daily time pushes the streak slot to an hour later, never past 23:30; overdue past 23:30 is dropped
    const late = (h: string) => reminderSlots({ ...base, dailyStudyTime: '22:00' }, new Date(`2026-11-30T${h}:00+03:30`));
    expect(late('22:59').streak).toBe(false);
    expect(late('23:00').streak).toBe(true);
    expect(late('23:59').overdue).toBe(false);
    // No daily time: only the streak slot
    expect(reminderSlots({ ...base, dailyStudyTime: null }, new Date('2026-11-30T21:30:00+03:30'))).toMatchObject({ daily: false, overdue: false, streak: true });
  });

  it('sends reminders only on the chosen weekdays and never in quiet hours', () => {
    const monday = new Date('2026-11-30T20:00:00+03:30');
    expect(reminderSlots({ ...base, reminderDays: [1, 2, 3, 4, 5] }, monday).daily).toBe(true);
    expect(reminderSlots({ ...base, reminderDays: [0, 6] }, monday)).toMatchObject({ daily: false, streak: false });
    expect(reminderSlots({ ...base, quietHoursStart: '19:30', quietHoursEnd: '21:00' }, monday).daily).toBe(false);
  });

  it('picks one review reminder per day, the most specific one enabled', () => {
    const all = () => true;
    expect(pickReviewReminder({ total: 0, recovery: 0, active: 0, archive: 0 }, all)).toBeNull();
    expect(pickReviewReminder({ total: 5, recovery: 1, active: 3, archive: 1 }, all)).toBe('RECOVERY_REVIEW');
    expect(pickReviewReminder({ total: 4, recovery: 0, active: 3, archive: 1 }, all)).toBe('DAILY_REVIEW');
    expect(pickReviewReminder({ total: 2, recovery: 0, active: 0, archive: 2 }, all)).toBe('ARCHIVE_REVIEW');
    expect(pickReviewReminder({ total: 5, recovery: 1, active: 3, archive: 1 }, (t) => t !== 'RECOVERY_REVIEW')).toBe('DAILY_REVIEW');
    expect(pickReviewReminder({ total: 2, recovery: 0, active: 0, archive: 2 }, (t) => t !== 'ARCHIVE_REVIEW')).toBe('DAILY_REVIEW');
    expect(pickReviewReminder({ total: 3, recovery: 0, active: 3, archive: 0 }, (t) => t !== 'DAILY_REVIEW')).toBeNull();
  });

  it('lists the milestones reached', () => {
    expect(reachedMilestones({ entries: 0, completedCycles: 0, archived: 0, streak: 0 })).toEqual([]);
    expect(reachedMilestones({ entries: 120, completedCycles: 2, archived: 1, streak: 8 })).toEqual(['entries_100', 'first_cycle', 'first_archive', 'streak_7']);
    expect(reachedMilestones({ entries: 1, completedCycles: 0, archived: 0, streak: 30 })).toEqual(['streak_7', 'streak_30']);
  });

  it('writes every reminder in English and natural Persian', () => {
    expect(reviewReminderText('RECOVERY_REVIEW', 'en', { total: 4, recovery: 1, archive: 0 }).body).toContain('1 item you forgot is due again');
    expect(reviewReminderText('ARCHIVE_REVIEW', 'fa', { total: 2, recovery: 0, archive: 2 }).body).toContain('۲');
    expect(overdueReminderText('en', 3).body).toBe('3 items are past due. Even a few reviews help whenever you have a moment.');
    expect(streakReminderText('fa', 12).title).toBe('زنجیرهٔ ۱۲ روزه‌تان را حفظ کنید');
    expect(milestoneText('streak_7', 'en').title).toBe('7-day streak');
    expect(milestoneText('entries_100', 'fa').title).toBe('۱۰۰ مورد در دفترتان');
  });
});
