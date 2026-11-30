// Re-test tasks, created only when the reviewer confirms them.
//
// One task per (update, case). A later revision reuses the open task and
// updates its target with a comment. A task the current revision no longer
// needs is marked and commented, never deleted, and reopens if needed again.
// Closing a task in Jira changes nothing here; only accepted evidence changes a case.

import { MODELED_CASES } from '../engine/regulation';
import type { CaseState } from '../engine/types';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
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

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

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

  const tasks = new Map((await store.listTasks(update.id)).map((t) => [t.caseId, t]));
  const outcomes: TaskOutcome[] = [];

  for (const row of view.rows) {
    const existing = tasks.get(row.caseId);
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
            `Warrant: no longer needed for ${update.id} revision ${revision.revision}. The case is now "${STATE_LABEL[row.state]}". This task stays for the record.`,
          );
          await save({ ...existing, state: 'no-longer-needed', target });
          outcomes.push({ caseId: row.caseId, outcome: 'no-longer-needed', issueKey: existing.issueKey });
        }
        continue;
      }

      if (existing) {
        const sameTarget = existing.target.revision === target.revision && existing.target.buildId === target.buildId;
        if (existing.state === 'open' && sameTarget) {
          outcomes.push({ caseId: row.caseId, outcome: 'unchanged', issueKey: existing.issueKey });
          continue;
        }
        const reopened = existing.state === 'no-longer-needed';
        await jira.addComment(
          existing.issueId,
          `Warrant: ${reopened ? 'needed again for' : 'target updated to'} ${update.id} revision ${revision.revision}, build ${revision.buildId}. Why: ${row.why}`,
        );
        await save({ ...existing, state: 'open', target });
        outcomes.push({ caseId: row.caseId, outcome: reopened ? 'reopened' : 'retargeted', issueKey: existing.issueKey });
        continue;
      }

      const testCase = MODELED_CASES.find((c) => c.id === row.caseId);
      const created = await createIssueOnce(deps, {
        subject: `task:${update.id}:${row.caseId}`,
        projectId: plan.projectId,
        body: () =>
          taskIssueBody(plan, {
            updateId: update.id,
            updateIssueKey: update.issueKey,
            caseId: row.caseId,
            caseLabel: row.caseLabel,
            paragraphs: testCase?.paragraphs ?? [],
            revision: revision.revision,
            buildId: revision.buildId,
            vehicleVariant: target.vehicleVariant,
            testPlanRevision: target.testPlanRevision,
            reason: row.why,
          }),
      });
      if (created.state === 'pending-resolution') {
        outcomes.push({ caseId: row.caseId, outcome: 'pending-resolution' });
        continue;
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
      outcomes.push({ caseId: row.caseId, outcome: 'created', issueKey: created.issue.key });
    } catch (error) {
      outcomes.push({ caseId: row.caseId, outcome: 'failed', error: message(error) });
    }
  }

  await store.audit(
    {
      actor: deps.actor,
      action: 'tasks-confirmed',
      subject: update.id,
      detail: { revision: revision.revision, outcomes: outcomes.map((o) => `${o.caseId}:${o.outcome}`) },
    },
    deps.nowMs(),
  );
  return { ok: true, revision: revision.revision, outcomes };
}
