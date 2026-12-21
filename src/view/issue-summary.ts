// What the Warrant panel shows on a Jira issue: the update's state on its own
// issue, or the case a re-test task is for.

import { runsNeeded } from '../engine/effort';
import type { CaseState } from '../engine/types';
import type { RecordView } from '../records/record-labels';
import { toRecordViews } from '../records/record-view';
import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import { toUpdateView } from './update-view';

export type IssueSummary =
  | {
      kind: 'approval';
      approvalId: string;
      name: string;
      cases: number;
      runs: number;
      /** Ids of the updates assessed against it. */
      updates: string[];
    }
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
      /** The latest one, or null. */
      assessmentId: string | null;
      /** What a second person said about it, or null while nobody has. */
      signed: 'agreed' | 'objected' | null;
      /** What the latest assessment leaves open. */
      openPoints: string[];
      /** Null while none is saved. */
      assessmentStatus: RecordView['status'] | null;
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
    const [records, signatures] = await Promise.all([store.listRecords(own.id), store.listSignatures(own.id)]);
    const [latest] = toRecordViews(records, review, signatures);
    return {
      kind: 'update',
      updateId: own.id,
      revision: review.revision.revision,
      headline: view.headline,
      supported: view.rows.length - open.length,
      total: view.rows.length,
      newRunsNeeded: runsNeeded(review.result.cases),
      open: open.map(({ caseId, caseLabel: label, state, stateLabel }) => ({ caseId, caseLabel: label, state, stateLabel })),
      assessmentStatus: latest?.status ?? null,
      signed: latest?.signature?.fits ? latest.signature.decision : null,
      openPoints: latest?.attention ?? [],
      assessmentId: latest?.id ?? null,
      assessment: latest
        ? `${latest.id}: ${latest.statusText}${latest.signature?.fits ? (latest.signature.decision === 'agreed' ? ' Signed by a second person.' : ' A second person objected.') : ''}`
        : 'No assessment saved yet.',
    };
  }

  const approval = (await store.listApprovals()).find((a) => a.issueId === issueId);
  if (approval) {
    const { catalog } = (await store.getApproval(approval.id))!;
    return {
      kind: 'approval',
      approvalId: approval.id,
      name: approval.name,
      cases: catalog.approval.cases.length,
      runs: catalog.runs.length,
      updates: updates.filter((u) => u.approvalId === approval.id).map((u) => u.id),
    };
  }

  for (const update of updates) {
    const task = (await store.listTasks(update.id)).find((t) => t.issueId === issueId);
    if (!task) continue;
    const review = await loadReview(store, update.id);
    if (!review) return null;
    const row = toUpdateView(review.result, review.input).rows.find((r) => r.caseId === task.caseId);
    if (!row) return null;
    return {
      kind: 'task',
      updateId: update.id,
      updateIssueKey: update.issueKey,
      revision: review.revision.revision,
      targetRevision: task.target.revision,
      caseId: task.caseId,
      caseLabel: row.caseLabel,
      state: row.state,
      stateLabel: row.stateLabel,
      why: row.why,
      build: task.target.buildId,
      stillNeeded: task.state === 'open' && !row.state.startsWith('carried-forward'),
    };
  }
  return null;
}
