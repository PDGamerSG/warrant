// Runs as days on the test track, and the last day to start driving for a release. Both
// rest on a team's own pace. Warrant has no number of its own: no published one was found.

export interface Pace {
  /** Runs the team drives in one day. */
  runsPerDay: number;
  /** Working days the report and the authority take after the last run. */
  daysAfter: number;
}

export interface Booking {
  days: number;
  /** The last working day on which driving can start. Null without a release date, or without runs. */
  startBy: string | null;
  /** True when that day has passed. */
  late: boolean;
}

/** A day that is started counts as a whole one. */
export const trackDays = (runs: number, runsPerDay: number): number => Math.ceil(runs / runsPerDay);

/** The day that leaves this many whole working days, Monday to Friday, before the release. Holidays are not known. */
export function latestStart(release: string, workingDays: number): string {
  const day = new Date(`${release}T00:00:00Z`);
  for (let left = workingDays; left > 0; ) {
    day.setUTCDate(day.getUTCDate() - 1);
    if (day.getUTCDay() % 6 !== 0) left -= 1;
  }
  return day.toISOString().slice(0, 10);
}

export function booking(runs: number, pace: Pace, release: string | null, today: string): Booking {
  const days = trackDays(runs, pace.runsPerDay);
  const startBy = release && days > 0 ? latestStart(release, days + pace.daysAfter) : null;
  return { days, startBy, late: startBy !== null && startBy < today };
}
