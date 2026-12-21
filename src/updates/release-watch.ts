// For the daily check: releases in Jira whose last day to start driving is near or has passed.
// The comment goes to updates that people can open, so it names the release and numbers only,
// never another update in it.

import { paceOf } from '../approvals/pace';
import { runsNeeded } from '../engine/effort';
import { booking, latestStart } from '../engine/track';
import type { JiraPort, JiraRelease } from '../jira/port';
import type { Store, StoredUpdate } from '../store/types';
import { decideRelease } from './release';
import type { Review } from './review';

/** How long before the last day to start it is mentioned, in working days: a test track has to be booked. */
const NOTICE_WORKING_DAYS = 10;

export interface StartNotice {
  /** The version in Jira. */
  releaseId: string;
  stage: 'soon' | 'late';
  text: string;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What to say on each update of one approval. Reads the versions once for all of them. */
export async function startNotices(
  { store, jira }: { store: Store; jira: Pick<JiraPort, 'releasesOf'> },
  reviews: readonly Review[],
  asOf: string,
): Promise<Map<string, StartNotice[]>> {
  const notices = new Map<string, StartNotice[]>();
  const [first] = reviews;
  const pace = first && (await paceOf(store, first.update.approvalId));
  if (!pace) return notices;

  const versions = await jira.releasesOf(reviews.map((r) => r.update.issueId));
  const releases = new Map<string, { release: JiraRelease; updates: StoredUpdate[] }>();
  for (const { update } of reviews) {
    for (const release of versions.get(update.issueId) ?? []) {
      if (!release.date) continue;
      const known = releases.get(release.id) ?? { release, updates: [] };
      releases.set(release.id, { release, updates: [...known.updates, update] });
    }
  }

  for (const { release, updates } of releases.values()) {
    const decided = await decideRelease({ store }, updates);
    const runs = decided.ok ? (decided.release.together?.runsNeeded ?? 0) : 0;
    const { days, startBy, late } = booking(runs, pace, release.date, asOf);
    if (!startBy || (!late && latestStart(startBy, NOTICE_WORKING_DAYS) > asOf)) continue;
    const planned = `Warrant: release ${release.name} is planned for ${release.date}`;
    const text = late
      ? `${planned}, and ${count(runs, 'new run is', 'new runs are')} still missing. The last day to start driving was ${startBy}. The date, the runs and the report no longer fit together.`
      : `${planned}. Its ${count(runs, 'new run takes', 'new runs take')} ${count(days, 'day', 'days')} on the track at ${count(pace.runsPerDay, 'run', 'runs')} a day${pace.daysAfter > 0 ? `, and the report ${count(pace.daysAfter, 'working day', 'working days')}` : ''}. Driving has to start by ${startBy}.`;
    // Where the runs are only needed because the updates ship together, all of them are told.
    const needing = updates.filter((u) => runsNeeded(reviews.find((r) => r.update.id === u.id)!.result.cases) > 0);
    for (const u of needing.length > 0 ? needing : updates) {
      notices.set(u.id, [...(notices.get(u.id) ?? []), { releaseId: release.id, stage: late ? 'late' : 'soon', text }]);
    }
  }
  return notices;
}
