// Re-test tasks, created only when the reviewer confirms them.
//
// One task per (update, case). A later revision reuses the open task and
// updates its target with a comment. A task the current revision no longer
// needs is marked and commented, never deleted, and reopens if needed again.
// Closing a task in Jira changes nothing here; only accepted evidence changes a case.

import { operationSubject } from '../approvals/subjects';
import type { CaseResult, CaseState } from '../engine/types';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
import { REGULATIONS, type Regulation } from '../engine/regulation';
import { taskIssueBody } from '../jira/issues';
import type { IssuePlan } from '../jira/preflight';
import type { TaskRecord, TaskTarget } from '../store/types';
import { loadReview } from '../updates/review';
import { STATE_LABEL, toUpdateView } from '../view/update-view';

/** States that a re-test can move forward. */
export const TASKABLE: ReadonlySet<CaseState> = new Set<CaseState>(['needs-evidence', 'on-hold']);

export interface ConfirmDeps extends CreateOnceDeps {
  actor: string;
}

export interface ConfirmRequest {
  updateId: string;
  revision: number;
  caseIds: string[];
}

export type TaskOutcome =
  | { caseId: string; outcome: 'created' | 'retargeted' | 'reopened' | 'unchanged' | 'no-longer-needed'; issueKey: string }
  | { caseId: string; outcome: 'pending-resolution' }
  | { caseId: string; outcome: 'failed'; error: string };

export type ConfirmResult =
  | { ok: true; revision: number; outcomes: TaskOutcome[] }
  | { ok: false; error: string; stale?: boolean };

const AT_ONCE = 4;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function toClose(c: CaseResult, { short, twoRuns }: Regulation): string {
  if (c.holdReason === 'failed-twice') return 'Agree the next step with the Technical Service before driving this test again.';
  if (c.state === 'on-hold') return 'Record in Warrant why the run failed. Warrant then shows how many runs the test still needs.';
  return c.runsNeeded === 1
    ? `One more passing run on this build, passing every check, closes the test (${short} ${twoRuns}).`
    : `Two passing runs on this build, each passing every check, close the test (${short} ${twoRuns}).`;
}

export async function confirmTasks(deps: ConfirmDeps, plan: IssuePlan, request: ConfirmRequest): Promise<ConfirmResult> {
  const { store, jira } = deps;
  const review = await loadReview(store, request.updateId);
  if (!review) return { ok: false, error: `${request.updateId} is not loaded. Load the sample first.` };
  const { update, revision, input, result } = review;
  if (revision.revision !== request.revision) {
    return {
      ok: false,
      stale: true,
      error: `${update.id} is now at revision ${revision.revision}. Reload and confirm again.`,
    };
  }

  const view = toUpdateView(result, input);
  const rowFor = new Map(view.rows.map((r) => [r.caseId, r]));
  const confirmed = new Set(request.caseIds);
  for (const caseId of confirmed) {
    const row = rowFor.get(caseId);
    if (!row || !TASKABLE.has(row.state)) {
      return { ok: false, error: `${caseId} does not need evidence in ${update.id} revision ${revision.revision}.` };
    }
  }

  const stored = await store.listTasks(update.id);
  const alive = stored.length > 0 ? await jira.existing(stored.map((t) => t.issueId)) : new Set<string>();
  const tasks = new Map(stored.map((t) => [t.caseId, t]));

  const handle = async (row: (typeof view.rows)[number]): Promise<TaskOutcome | null> => {
    const known = tasks.get(row.caseId);
    // A task deleted in Jira is gone for good; the case gets a new one when it is confirmed.
    const existing = known && alive.has(known.issueId) ? known : undefined;
    const target: TaskTarget = {
      revision: revision.revision,
      buildId: revision.buildId,
      vehicleVariant: input.approval.vehicleVariant,
      testPlanRevision: input.approval.testPlanRevision,
      reason: row.why,
    };
    const save = (task: TaskRecord) => store.saveTask(task, deps.nowMs());

    try {
      if (!confirmed.has(row.caseId)) {
        // Only tasks whose case is now supported are parked; unconfirmed cases that still need evidence keep theirs.
        if (existing?.state === 'open' && !TASKABLE.has(row.state)) {
          await jira.addComment(
            existing.issueId,
            `Warrant: no longer needed for ${update.id} revision ${revision.revision}. The test is now "${STATE_LABEL[row.state]}". This task stays for the record.`,
          );
          await save({ ...existing, state: 'no-longer-needed', target });
          return { caseId: row.caseId, outcome: 'no-longer-needed', issueKey: existing.issueKey };
        }
        return null;
      }

      if (existing) {
        const sameTarget = existing.target.revision === target.revision && existing.target.buildId === target.buildId;
        if (existing.state === 'open' && sameTarget) {
          return { caseId: row.caseId, outcome: 'unchanged', issueKey: existing.issueKey };
        }
        const reopened = existing.state === 'no-longer-needed';
        await jira.addComment(
          existing.issueId,
          `Warrant: ${reopened ? 'needed again for' : 'target updated to'} ${update.id} revision ${revision.revision}, build ${revision.buildId}. Why: ${row.why}`,
        );
        await save({ ...existing, state: 'open', target });
        return { caseId: row.caseId, outcome: reopened ? 'reopened' : 'retargeted', issueKey: existing.issueKey };
      }

      const testCase = input.approval.cases.find((c) => c.id === row.caseId);
      const created = await createIssueOnce(deps, {
        subject: operationSubject('task', update.approvalId, `${update.id}:${row.caseId}${known ? `:after-${known.issueId}` : ''}`),
        projectId: plan.projectId,
        body: () =>
          taskIssueBody(plan, {
            updateId: update.id,
            updateIssueKey: update.issueKey,
            caseId: row.caseId,
            caseLabel: row.caseLabel,
            regulation: input.approval.regulation,
            paragraphs: testCase?.paragraphs ?? [],
            revision: revision.revision,
            buildId: revision.buildId,
            vehicleVariant: target.vehicleVariant,
            testPlanRevision: target.testPlanRevision,
            reason: row.why,
            toClose: toClose(result.cases.find((c) => c.caseId === row.caseId)!, REGULATIONS[input.approval.regulation]),
          }),
      });
      if (created.state === 'pending-resolution') {
        return { caseId: row.caseId, outcome: 'pending-resolution' };
      }
      await save({
        id: created.operationId,
        updateId: update.id,
        caseId: row.caseId,
        state: 'open',
        issueId: created.issue.id,
        issueKey: created.issue.key,
        target,
      });
      return { caseId: row.caseId, outcome: 'created', issueKey: created.issue.key };
    } catch (error) {
      return { caseId: row.caseId, outcome: 'failed', error: message(error) };
    }
  };

  // A few at a time: ten tasks one after another can outlast the function's time limit.
  const outcomes: TaskOutcome[] = [];
  for (let i = 0; i < view.rows.length; i += AT_ONCE) {
    const batch = await Promise.all(view.rows.slice(i, i + AT_ONCE).map(handle));
    outcomes.push(...batch.filter((o): o is TaskOutcome => o !== null));
  }

  await store.audit(
    {
      actor: deps.actor,
      action: 'tasks-confirmed',
      subject: update.id,
      updateId: update.id,
      detail: { revision: revision.revision, outcomes: outcomes.map((o) => `${o.caseId}:${o.outcome}`) },
    },
    deps.nowMs(),
  );
  return { ok: true, revision: revision.revision, outcomes };
}
