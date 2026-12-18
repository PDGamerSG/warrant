// What the Warrant panel shows on a Jira issue: the update's state on its own
// issue, or the case a re-test task is for.

import { runsNeeded } from '../engine/effort';
import { MODELED_CASES, caseLabel } from '../engine/regulation';
import type { CaseState } from '../engine/types';
import { toRecordViews } from '../records/record-view';
import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import { toUpdateView } from './update-view';

export type IssueSummary =
  | {
      kind: 'update';
      updateId: string;
      revision: number;
      headline: string;
      supported: number;
      total: number;
      newRunsNeeded: number;
      open: Array<{ caseId: string; caseLabel: string; state: CaseState; stateLabel: string }>;
      assessment: string;
    }
  | {
      kind: 'task';
      updateId: string;
      updateIssueKey: string;
      revision: number;
      targetRevision: number;
      caseId: string;
      caseLabel: string;
      state: CaseState;
      stateLabel: string;
      why: string;
      build: string;
      stillNeeded: boolean;
    };

export async function issueSummary(store: Store, issueId: string): Promise<IssueSummary | null> {
  const updates = await store.listUpdates();
  const own = updates.find((u) => u.issueId === issueId);
  if (own) {
    const review = await loadReview(store, own.id);
    if (!review) return null;
    const view = toUpdateView(review.result, review.input);
    const open = view.rows.filter((r) => !r.state.startsWith('carried-forward'));
    const [latest] = toRecordViews(await store.listRecords(own.id), review.vector);
    return {
      kind: 'update',
      updateId: own.id,
      revision: review.revision.revision,
      headline: view.headline,
      supported: view.rows.length - open.length,
      total: view.rows.length,
      newRunsNeeded: runsNeeded(review.result.cases),
      open: open.map(({ caseId, caseLabel: label, state, stateLabel }) => ({ caseId, caseLabel: label, state, stateLabel })),
      assessment: latest ? `${latest.id}: ${latest.statusText}` : 'No assessment saved yet.',
    };
  }

  for (const update of updates) {
    const task = (await store.listTasks(update.id)).find((t) => t.issueId === issueId);
    if (!task) continue;
    const review = await loadReview(store, update.id);
    if (!review) return null;
    const row = toUpdateView(review.result, review.input).rows.find((r) => r.caseId === task.caseId);
    const testCase = MODELED_CASES.find((c) => c.id === task.caseId);
    if (!row || !testCase) return null;
    return {
      kind: 'task',
      updateId: update.id,
      updateIssueKey: update.issueKey,
      revision: review.revision.revision,
      targetRevision: task.target.revision,
      caseId: task.caseId,
      caseLabel: caseLabel(testCase),
      state: row.state,
      stateLabel: row.stateLabel,
      why: row.why,
      build: task.target.buildId,
      stillNeeded: task.state === 'open' && !row.state.startsWith('carried-forward'),
    };
  }
  return null;
}
