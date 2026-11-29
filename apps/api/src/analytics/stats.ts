/** Pure analytics helpers (D-027). Dates are local calendar days, YYYY-MM-DD. */

const DAY = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
  return toDay(toMs(day) + n * DAY);
}

/**
 * Current streak: consecutive days with at least one review, ending today, or
 * yesterday when today has no review yet (the streak isn't lost until the day ends).
 * Longest: the longest such run ever.
 */
export function streaks(reviewDays: readonly string[], today: string): { current: number; longest: number } {
  const days = [...new Set(reviewDays)].sort();
  let longest = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && toMs(days[i]!) - toMs(days[i - 1]!) === DAY ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  return { current, longest };
}

export interface DayCounts {
  date: string;
  remembered: number;
  difficult: number;
  forgotten: number;
}

/** One row per day for the last `days` days (oldest first), zero-filled. */
export function fillActivity(rows: readonly { day: string; outcome: string; count: number }[], today: string, days: number): DayCounts[] {
  const out = new Map<string, DayCounts>();
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    out.set(date, { date, remembered: 0, difficult: 0, forgotten: 0 });
  }
  for (const r of rows) {
    const d = out.get(r.day);
    const k = r.outcome.toLowerCase() as 'remembered' | 'difficult' | 'forgotten';
    if (d && k in d) d[k] += r.count;
  }
  return [...out.values()];
}

/** Share of attempts recalled (remembered or difficult count as recalled; difficult counts half). */
export function retention(remembered: number, difficult: number, forgotten: number): number | null {
  const total = remembered + difficult + forgotten;
  if (total === 0) return null;
  return Math.round(((remembered + difficult * 0.5) / total) * 100);
}
