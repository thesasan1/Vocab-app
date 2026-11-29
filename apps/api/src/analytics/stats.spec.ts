import { fillActivity, retention, streaks } from './stats';

describe('analytics helpers', () => {
  it('counts the current and longest streak', () => {
    expect(streaks([], '2026-11-29')).toEqual({ current: 0, longest: 0 });
    expect(streaks(['2026-11-27', '2026-11-28', '2026-11-29'], '2026-11-29')).toEqual({ current: 3, longest: 3 });
    // Nothing yet today: yesterday's streak still counts
    expect(streaks(['2026-11-27', '2026-11-28'], '2026-11-29')).toEqual({ current: 2, longest: 2 });
    // A gap breaks it
    expect(streaks(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-27'], '2026-11-29')).toEqual({ current: 0, longest: 3 });
    expect(streaks(['2026-11-29', '2026-11-29'], '2026-11-29')).toEqual({ current: 1, longest: 1 });
  });

  it('zero-fills activity oldest first', () => {
    const a = fillActivity([{ day: '2026-11-29', outcome: 'REMEMBERED', count: 2 }, { day: '2026-11-28', outcome: 'FORGOTTEN', count: 1 }, { day: '2026-10-01', outcome: 'REMEMBERED', count: 9 }], '2026-11-29', 3);
    expect(a).toEqual([
      { date: '2026-11-27', remembered: 0, difficult: 0, forgotten: 0 },
      { date: '2026-11-28', remembered: 0, difficult: 0, forgotten: 1 },
      { date: '2026-11-29', remembered: 2, difficult: 0, forgotten: 0 },
    ]);
  });

  it('computes retention, counting difficult as half', () => {
    expect(retention(0, 0, 0)).toBeNull();
    expect(retention(3, 2, 1)).toBe(67);
  });
});
