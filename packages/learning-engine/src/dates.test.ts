import { describe, expect, it } from 'vitest';
import { addDays, addMonths, compareLocalDates, daysBetween, isValidTimezone, parseLocalDate, toLocalDate } from './dates.js';

describe('dates', () => {
  it('derives the local calendar date in a timezone', () => {
    const instant = new Date('2026-11-29T22:30:00Z');
    expect(toLocalDate(instant, 'UTC')).toBe('2026-11-29');
    expect(toLocalDate(instant, 'Asia/Tehran')).toBe('2026-11-30'); // UTC+3:30
    expect(toLocalDate(instant, 'America/Los_Angeles')).toBe('2026-11-29');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('adds months with end-of-month clamping', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-08-31', 3)).toBe('2026-11-30');
    expect(addMonths('2026-09-15', 6)).toBe('2027-03-15');
    expect(addMonths('2026-12-31', 6)).toBe('2027-06-30');
  });

  it('is unaffected by daylight-saving transitions', () => {
    // US DST ends 2026-11-01. A review "1 day" later is still the next calendar day.
    const lateEvening = new Date('2026-11-01T06:30:00Z'); // 23:30 PDT Oct 31
    const start = toLocalDate(lateEvening, 'America/Los_Angeles');
    expect(start).toBe('2026-10-31');
    expect(addDays(start, 1)).toBe('2026-11-01');
    expect(addDays(start, 3)).toBe('2026-11-03');
  });

  it('compares and diffs dates', () => {
    expect(compareLocalDates('2026-01-01', '2026-01-02')).toBe(-1);
    expect(compareLocalDates('2026-01-02', '2026-01-02')).toBe(0);
    expect(daysBetween('2026-02-27', '2026-03-02')).toBe(3);
  });

  it('rejects invalid input', () => {
    expect(() => parseLocalDate('2026-02-30')).toThrow(RangeError);
    expect(() => parseLocalDate('26-1-1')).toThrow(RangeError);
    expect(isValidTimezone('Mars/Base')).toBe(false);
    expect(() => toLocalDate(new Date(), 'Mars/Base')).toThrow(RangeError);
  });
});
