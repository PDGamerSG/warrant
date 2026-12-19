// The daily check. People change revisions, results and assumptions on the page and see
// the answer at once. What nobody sees is an assumption that expires: the same inputs,
// another answer. This check compares each update with what it saw the day before and
// comments on the Jira work item when the answer changed by itself, or will soon.

import { caseLabel } from '../engine/regulation';
import type { JiraPort } from '../jira/port';
import type { Store } from '../store/types';
import { STATE_LABEL } from '../view/update-view';
import type { CaseState } from '../engine/types';
import { today } from '../approvals/catalog';
import { loadReview, type Review } from './review';

export interface WatchDeps {
  store: Store;
  jira: Pick<JiraPort, 'addComment'>;
  nowMs: () => number;
}

export interface WatchReport {
  checked: number;
  commented: string[];
  failed: string[];
}

const NOTICE_DAYS = 14;
const EXPIRES = 'expires:';

/** Case states, plus the assumptions in use that end within two weeks. */
function seen(review: Review, asOf: string): Record<string, string> {
  const soon = new Date(Date.parse(`${asOf}T00:00:00Z`) + NOTICE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const used = new Set(review.result.cases.map((c) => c.assumptionId));
  return {
    ...Object.fromEntries(review.result.cases.map((c) => [c.caseId, c.state])),
    ...Object.fromEntries(
      review.input.evidence.assumptions
        .filter((a) => used.has(a.id) && a.expiresAt && a.expiresAt <= soon)
        .map((a) => [`${EXPIRES}${a.id}`, a.expiresAt!]),
    ),
  };
}

function commentFor(review: Review, before: Record<string, string>, now: Record<string, string>): string[] {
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
      `Warrant: assumption ${id} ends after ${now[key]}. ${carried} ${carried === 1 ? 'case' : 'cases'} of ${update.id} ${carried === 1 ? 'rests' : 'rest'} on it and will then need new runs.`,
    );
  }
  return lines;
}

export async function dailyCheck(deps: WatchDeps): Promise<WatchReport> {
  const { store, jira } = deps;
  const asOf = today(deps.nowMs());
  const report: WatchReport = { checked: 0, commented: [], failed: [] };
  for (const { id } of await store.listUpdates()) {
    try {
      const review = await loadReview(store, id, {}, asOf);
      if (!review) continue;
      const { revision, evidence, assumptions } = review.vector;
      const vector = `${revision}|${evidence}|${assumptions}`;
      const states = seen(review, asOf);
      const before = await store.getWatch(id);
      // After a change by a person the old states say nothing; only the notice about an ending is new.
      const known = before?.vector === vector ? before.states : Object.fromEntries(Object.entries(before?.states ?? {}).filter(([k]) => k.startsWith(EXPIRES)));
      const lines = commentFor(review, known, states);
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
  return report;
}
