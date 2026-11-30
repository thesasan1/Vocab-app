/**
 * Pure reminder rules (D-025, D-043). Everything is in the user's local time.
 */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Local date (YYYY-MM-DD), minutes since local midnight and weekday (0 = Sunday) for an instant in a time zone. */
export function localClock(now: Date, timezone: string): { date: string; minutes: number; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')), weekday: Math.max(0, WEEKDAYS.indexOf(get('weekday'))) };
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
  /** Weekdays (0 = Sunday) on which reminders go out. Missing = every day. */
  reminderDays?: number[] | null;
}

/** Hours after the daily reminder at which the "still overdue" reminder goes out. */
export const OVERDUE_DELAY_MIN = 180;
/** Streak reminder: 21:00, or an hour after a late daily reminder; never after 23:30. */
export const STREAK_TIME_MIN = 21 * 60;
const LAST_SLOT_MIN = 23 * 60 + 30;
/** The overdue reminder repeats at most every this many days. */
export const OVERDUE_EVERY_DAYS = 2;

export interface ReminderSlots {
  localDate: string;
  /** The day's review reminder (or the "add a word" nudge when nothing is due). */
  daily: boolean;
  overdue: boolean;
  streak: boolean;
}

/**
 * Which scheduled reminders are due right now. A slot is due once its local
 * time has passed today, outside quiet hours, on a chosen weekday, with the
 * global switch on. Callers dedupe per local date, so a reminder held by quiet
 * hours or downtime still arrives once, later that day.
 */
export function reminderSlots(s: ReminderSettings, now: Date): ReminderSlots {
  const { date, minutes, weekday } = localClock(now, s.timezone);
  const none = { localDate: date, daily: false, overdue: false, streak: false };
  if (!s.notificationsEnabled) return none;
  if (s.reminderDays && !s.reminderDays.includes(weekday)) return none;
  if (inQuietHours(minutes, s.quietHoursStart, s.quietHoursEnd)) return none;
  const daily = s.dailyStudyTime ? hhmmToMinutes(s.dailyStudyTime) : null;
  const overdueAt = daily !== null ? daily + OVERDUE_DELAY_MIN : null;
  const streakAt = Math.min(LAST_SLOT_MIN, Math.max(STREAK_TIME_MIN, daily !== null ? daily + 60 : 0));
  return {
    localDate: date,
    daily: daily !== null && minutes >= daily,
    overdue: overdueAt !== null && overdueAt <= LAST_SLOT_MIN && minutes >= overdueAt,
    streak: minutes >= streakAt,
  };
}

/** Kept for callers and tests that only need the daily slot. */
export function dailyReminderDue(s: ReminderSettings, now: Date): { due: boolean; localDate: string } {
  const r = reminderSlots(s, now);
  return { due: r.daily, localDate: r.localDate };
}

export type ReviewReminderType = 'RECOVERY_REVIEW' | 'DAILY_REVIEW' | 'ARCHIVE_REVIEW';

/**
 * The day's single review reminder takes the most specific type the user has
 * enabled: recovery items first, then the normal daily review, then archive-only
 * days. One reminder a day, never three.
 */
export function pickReviewReminder(
  counts: { total: number; recovery: number; active: number; archive: number },
  enabled: (t: ReviewReminderType) => boolean,
): ReviewReminderType | null {
  if (counts.total === 0) return null;
  if (counts.recovery > 0 && enabled('RECOVERY_REVIEW')) return 'RECOVERY_REVIEW';
  if (counts.active === 0 && counts.archive > 0 && enabled('ARCHIVE_REVIEW')) return 'ARCHIVE_REVIEW';
  if (enabled('DAILY_REVIEW')) return 'DAILY_REVIEW';
  if (counts.archive > 0 && enabled('ARCHIVE_REVIEW')) return 'ARCHIVE_REVIEW';
  if (counts.recovery > 0 && enabled('RECOVERY_REVIEW')) return 'RECOVERY_REVIEW';
  return null;
}

export type MilestoneKey = 'entries_100' | 'entries_500' | 'first_cycle' | 'first_archive' | 'streak_7' | 'streak_30' | 'streak_100';

export interface MilestoneFacts {
  entries: number;
  completedCycles: number;
  archived: number;
  streak: number;
}

/** Every milestone these facts have reached, in a stable order. */
export function reachedMilestones(f: MilestoneFacts): MilestoneKey[] {
  const out: MilestoneKey[] = [];
  if (f.entries >= 100) out.push('entries_100');
  if (f.entries >= 500) out.push('entries_500');
  if (f.completedCycles >= 1) out.push('first_cycle');
  if (f.archived >= 1) out.push('first_archive');
  if (f.streak >= 7) out.push('streak_7');
  if (f.streak >= 30) out.push('streak_30');
  if (f.streak >= 100) out.push('streak_100');
  return out;
}

type Lang = 'en' | 'fa';
const lang = (l: string): Lang => (l === 'fa' ? 'fa' : 'en');
const faNum = (n: number) => n.toLocaleString('fa-IR');
const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

export interface Text {
  title: string;
  body: string;
}

/** Reminder text in the user's interface language. */
export function dailyReminderText(l: string, count: number): Text {
  if (lang(l) === 'fa') return { title: 'وقت مرور روزانه است', body: `${faNum(count)} مورد منتظر شماست. چند دقیقه کافی است.` };
  return { title: 'Time for your daily review', body: `${count} ${count === 1 ? 'item is' : 'items are'} waiting. A few minutes is enough.` };
}

export function reviewReminderText(type: ReviewReminderType, l: string, counts: { total: number; recovery: number; archive: number }): Text {
  if (type === 'DAILY_REVIEW') return dailyReminderText(l, counts.total);
  const fa = lang(l) === 'fa';
  if (type === 'RECOVERY_REVIEW') {
    return fa
      ? { title: 'وقت بازیابی واژه‌های فراموش‌شده', body: `${faNum(counts.recovery)} مورد در حال بازیابی امروز موعد دارد. مرورشان کنید تا دوباره در ذهنتان بمانند. امروز روی هم ${faNum(counts.total)} مورد دارید.` }
      : { title: 'Recovery review is due', body: `${items(counts.recovery)} you forgot ${counts.recovery === 1 ? 'is' : 'are'} due again. Review now to win ${counts.recovery === 1 ? 'it' : 'them'} back. ${counts.total} in total today.` };
  }
  return fa
    ? { title: 'مرور آرشیو امروز', body: `${faNum(counts.archive)} مورد آرشیوشده برای سنجش ماندگاری موعد دارد. مرورش زیاد طول نمی‌کشد.` }
    : { title: 'Archive check-in due', body: `${items(counts.archive)} from your archive ${counts.archive === 1 ? 'is' : 'are'} due for a retention check. It won’t take long.` };
}

export function overdueReminderText(l: string, overdue: number): Text {
  if (lang(l) === 'fa') return { title: 'چند مرور عقب افتاده', body: `${faNum(overdue)} مورد از موعدش گذشته است. هر وقت فرصت کردید، حتی چند تا مرور هم کمک می‌کند.` };
  return { title: 'Some reviews are overdue', body: `${items(overdue)} ${overdue === 1 ? 'is' : 'are'} past due. Even a few reviews help whenever you have a moment.` };
}

export function streakReminderText(l: string, streak: number): Text {
  if (lang(l) === 'fa') return { title: `زنجیرهٔ ${faNum(streak)} روزه‌تان را حفظ کنید`, body: 'امروز هنوز مروری نکرده‌اید. یک مرور کوتاه کافی است تا زنجیره ادامه پیدا کند.' };
  return { title: `Keep your ${streak}-day streak`, body: 'You haven’t reviewed today yet. One short review keeps the streak going.' };
}

export function dailyStudyText(l: string): Text {
  if (lang(l) === 'fa') return { title: 'امروز مروری ندارید', body: 'فرصت خوبی است تا یک واژه یا عبارت تازه به دفترتان اضافه کنید.' };
  return { title: 'Nothing to review today', body: 'A good moment to add a new word or phrase to your notebook.' };
}

const MILESTONE_TEXT: Record<MilestoneKey, Record<Lang, Text>> = {
  entries_100: {
    en: { title: '100 entries in your notebook', body: 'That’s a real vocabulary. Keep reviewing and it stays with you.' },
    fa: { title: '۱۰۰ مورد در دفترتان', body: 'این یک واژگان واقعی است. با مرور مرتب در ذهنتان می‌ماند.' },
  },
  entries_500: {
    en: { title: '500 entries', body: 'Five hundred words and phrases. Impressive dedication.' },
    fa: { title: '۵۰۰ مورد', body: 'پانصد واژه و عبارت. پشتکارتان ستودنی است.' },
  },
  first_cycle: {
    en: { title: 'First learning cycle complete', body: 'You remembered an item through every step of its cycle.' },
    fa: { title: 'اولین چرخهٔ یادگیری کامل شد', body: 'یک مورد را در همهٔ مراحل چرخه‌اش به خاطر سپردید.' },
  },
  first_archive: {
    en: { title: 'Your first item is archived', body: 'It’s mastered. We’ll check in now and then so it stays that way.' },
    fa: { title: 'اولین مورد به آرشیو رفت', body: 'آن را کاملاً یاد گرفته‌اید. هر از گاهی مرورش می‌کنیم تا همین‌طور بماند.' },
  },
  streak_7: {
    en: { title: '7-day streak', body: 'A full week of reviews in a row. Nicely done.' },
    fa: { title: 'زنجیرهٔ ۷ روزه', body: 'یک هفتهٔ کامل پشت سر هم مرور کردید. آفرین.' },
  },
  streak_30: {
    en: { title: '30-day streak', body: 'A month of daily reviews. This is a habit now.' },
    fa: { title: 'زنجیرهٔ ۳۰ روزه', body: 'یک ماه مرور روزانه. دیگر برایتان عادت شده است.' },
  },
  streak_100: {
    en: { title: '100-day streak', body: 'One hundred days in a row. Outstanding.' },
    fa: { title: 'زنجیرهٔ ۱۰۰ روزه', body: 'صد روز پشت سر هم. فوق‌العاده است.' },
  },
};

export function milestoneText(key: MilestoneKey, l: string): Text {
  return MILESTONE_TEXT[key][lang(l)];
}
