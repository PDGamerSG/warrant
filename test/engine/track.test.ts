import { describe, expect, it } from 'vitest';
import { booking, latestStart, trackDays } from '../../src/engine/track';

describe('days on the test track', () => {
  it('counts a started day as a whole one, and no runs as none', () => {
    expect([0, 1, 6, 7, 20].map((runs) => trackDays(runs, 6))).toEqual([0, 1, 1, 2, 4]);
  });

  it('counts back in working days, so a weekend is no time to drive', () => {
    // 15 January 2027 is a Friday, 18 January a Monday.
    expect(latestStart('2027-01-15', 1)).toBe('2027-01-14');
    expect(latestStart('2027-01-18', 1)).toBe('2027-01-15');
    expect(latestStart('2027-01-18', 6)).toBe('2027-01-08');
    expect(latestStart('2027-01-17', 1)).toBe('2027-01-15');
  });

  it('gives the last day to start for a release, with the days its report takes', () => {
    const pace = { runsPerDay: 6, daysAfter: 5 };
    // Two days of driving and five for the report before Friday 15 January.
    expect(booking(9, pace, '2027-01-15', '2026-12-21')).toEqual({ days: 2, startBy: '2027-01-06', late: false });
    expect(booking(9, pace, '2027-01-15', '2027-01-06')).toMatchObject({ late: false });
    expect(booking(9, pace, '2027-01-15', '2027-01-07')).toMatchObject({ late: true });
  });

  it('needs no date without a release date or without runs', () => {
    const pace = { runsPerDay: 6, daysAfter: 5 };
    expect(booking(9, pace, null, '2026-12-21')).toEqual({ days: 2, startBy: null, late: false });
    expect(booking(0, pace, '2026-12-22', '2026-12-21')).toEqual({ days: 0, startBy: null, late: false });
  });
});
