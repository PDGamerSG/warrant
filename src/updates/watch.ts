// The daily check. People change revisions, results and assumptions on the page and see
// the answer at once. What nobody sees is an assumption that expires: the same inputs,
// another answer. This check compares each update with what it saw the day before and
// comments on the Jira work item when the answer changed by itself, or will soon. It also
// says when a release planned in Jira runs out of time for its runs.

import { caseLabel } from '../engine/regulation';
import type { JiraPort } from '../jira/port';
import type { Store, StoredUpdate } from '../store/types';
import { STATE_LABEL } from '../view/update-view';
import type { CaseState } from '../engine/types';
import { today } from '../approvals/catalog';
import { startNotices, type StartNotice } from './release-watch';
import { loadReviews, type Review } from './review';

export interface WatchDeps {
  store: Store;
  jira: Pick<JiraPort, 'addComment' | 'releasesOf'>;
  nowMs: () => number;
}

export interface WatchReport {
  checked: number;
  commented: string[];
  failed: string[];
}

const NOTICE_DAYS = 14;
/** Updates decided together. */
const AT_ONCE = 100;
const EXPIRES = 'expires:';
const STARTS = 'start:';
/** What was said about time stays said, also after a person changed the update. */
const isNotice = (key: string) => key.startsWith(EXPIRES) || key.startsWith(STARTS);

/** Case states, plus the assumptions in use that end within two weeks, and the releases that run out of time. */
function seen(review: Review, starts: readonly StartNotice[], asOf: string): Record<string, string> {
  const soon = new Date(Date.parse(`${asOf}T00:00:00Z`) + NOTICE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const used = new Set(review.result.cases.map((c) => c.assumptionId));
  return {
    ...Object.fromEntries(review.result.cases.map((c) => [c.caseId, c.state])),
    ...Object.fromEntries(
      review.input.evidence.assumptions
        .filter((a) => used.has(a.id) && a.expiresAt && a.expiresAt <= soon)
        .map((a) => [`${EXPIRES}${a.id}`, a.expiresAt!]),
    ),
    ...Object.fromEntries(starts.map((n) => [`${STARTS}${n.releaseId}`, n.stage])),
  };
}

function commentFor(review: Review, starts: readonly StartNotice[], before: Record<string, string>, now: Record<string, string>): string[] {
  const { update, input, result } = review;
  const changed = input.approval.cases.filter((c) => before[c.id] !== undefined && before[c.id] !== now[c.id]);
  const label = (s: string) => STATE_LABEL[s as CaseState] ?? s;
  const ending = Object.keys(now).filter((k) => k.startsWith(EXPIRES) && before[k] !== now[k]);
  const lines: string[] = [];
  if (changed.length > 0) {
    lines.push(
      `Warrant: the answer for ${update.id} revision ${result.revision} changed although nobody changed the update. An assumption started or ended.`,
      ...changed.map((c) => `${caseLabel(c)}: ${label(before[c.id]!)} before, ${label(now[c.id]!)} now.`),
    );
  }
  for (const key of ending) {
    const id = key.slice(EXPIRES.length);
    const carried = result.cases.filter((c) => c.assumptionId === id).length;
    lines.push(
      `Warrant: assumption ${id} ends after ${now[key]}. ${carried} ${carried === 1 ? 'test' : 'tests'} of ${update.id} ${carried === 1 ? 'rests' : 'rest'} on it and will then need new runs.`,
    );
  }
  lines.push(...starts.filter((n) => before[`${STARTS}${n.releaseId}`] !== n.stage).map((n) => n.text));
  return lines;
}

export async function dailyCheck(deps: WatchDeps): Promise<WatchReport> {
  const { store } = deps;
  const asOf = today(deps.nowMs());
  const report: WatchReport = { checked: 0, commented: [], failed: [] };
  const updates = await store.listUpdates();
  const approvals = new Map<string, StoredUpdate[]>();
  for (const u of updates) approvals.set(u.approvalId, [...(approvals.get(u.approvalId) ?? []), u]);
  for (const all of approvals.values()) {
    // What belongs to the approval is read once for each group, not for each update.
    for (let i = 0; i < all.length; i += AT_ONCE) await checkGroup(deps, all.slice(i, i + AT_ONCE), asOf, report);
  }
  return report;
}

async function checkGroup(deps: WatchDeps, updates: StoredUpdate[], asOf: string, report: WatchReport): Promise<void> {
  const { store, jira } = deps;
  const reviews = await loadReviews(store, updates, asOf).catch(() => null);
  if (!reviews) {
    report.failed.push(...updates.map((u) => u.id));
    return;
  }
  // Without the versions the rest is still worth checking.
  const starts = await startNotices(deps, reviews, asOf).catch(() => new Map<string, StartNotice[]>());
  for (const review of reviews) {
    const { id } = review.update;
    try {
      const { revision, evidence, assumptions } = review.vector;
      const vector = `${revision}|${evidence}|${assumptions}`;
      const notices = starts.get(id) ?? [];
      const states = seen(review, notices, asOf);
      const before = await store.getWatch(id);
      // After a change by a person the old states say nothing; only the notice about an ending is new.
      const known = before?.vector === vector ? before.states : Object.fromEntries(Object.entries(before?.states ?? {}).filter(([k]) => isNotice(k)));
      const lines = commentFor(review, notices, known, states);
      if (lines.length > 0) {
        await jira.addComment(review.update.issueId, lines, 'app');
        report.commented.push(id);
      }
      await store.saveWatch({ updateId: id, vector, states }, deps.nowMs());
      report.checked += 1;
    } catch {
      // One unreadable update or deleted work item must not stop the others.
      report.failed.push(id);
    }
  }
}
