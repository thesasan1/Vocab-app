/**
 * Pure reminder rules (D-025). Everything is in the user's local time.
 */

/** Local date (YYYY-MM-DD) and minutes since local midnight for an instant in a time zone. */
export function localClock(now: Date, timezone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

export function hhmmToMinutes(v: string): number {
  const [h, m] = v.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Quiet hours may wrap past midnight (23:00–07:00). Start inclusive, end exclusive. */
export function inQuietHours(minutes: number, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const s = hhmmToMinutes(start);
  const e = hhmmToMinutes(end);
  if (s === e) return false;
  return s < e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
}

export interface ReminderSettings {
  notificationsEnabled: boolean;
  dailyStudyTime: string | null;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  timezone: string;
}

/**
 * The daily review reminder is due once the local reminder time has passed
 * today and we're outside quiet hours. Callers dedupe per local date, so a
 * reminder delayed by quiet hours or downtime still arrives once, later that day.
 */
export function dailyReminderDue(s: ReminderSettings, now: Date): { due: boolean; localDate: string } {
  const { date, minutes } = localClock(now, s.timezone);
  if (!s.notificationsEnabled || !s.dailyStudyTime) return { due: false, localDate: date };
  const due = minutes >= hhmmToMinutes(s.dailyStudyTime) && !inQuietHours(minutes, s.quietHoursStart, s.quietHoursEnd);
  return { due, localDate: date };
}

/** Reminder text in the user's interface language. */
export function dailyReminderText(lang: string, count: number): { title: string; body: string } {
  if (lang === 'fa') {
    const n = count.toLocaleString('fa-IR');
    return { title: 'وقت مرور روزانه است', body: `${n} مورد منتظر شماست. چند دقیقه کافی است.` };
  }
  return { title: 'Time for your daily review', body: `${count} ${count === 1 ? 'item is' : 'items are'} waiting. A few minutes is enough.` };
}
