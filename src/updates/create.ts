// Assessing a change the sample does not contain: one Jira issue, one stored update,
// one first revision. A retry after a lost answer finishes the same update.

import { applyChange, type BuildChange } from '../engine/revision';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
import { updateIssueBody } from '../jira/issues';
import type { IssuePlan } from '../jira/preflight';
import { BASELINE, SAMPLE_APPROVAL, SAMPLE_UPDATES } from '../sample/aeb-sample';
import { changeLines } from './describe';

export interface NewUpdate {
  title: string;
  edits: Record<string, number>;
  /** A new version of the braking controller, or null when it stays. */
  controllerVersion: string | null;
  /** The update a lost Jira answer left unfinished. */
  retryOf: string | null;
}

export type CreateUpdateOutcome =
  | { ok: true; updateId: string; issueKey: string }
  | { ok: false; error: string; pending?: string };

/** Sample updates take the first numbers. */
const FIRST_FREE = Math.max(...SAMPLE_UPDATES.map((u) => Number(u.id.slice(2))));

export async function createUpdate(
  deps: CreateOnceDeps & { actor: string },
  plan: IssuePlan,
  request: NewUpdate,
): Promise<CreateUpdateOutcome> {
  const { store } = deps;
  const updateId = request.retryOf ?? `U-${FIRST_FREE + (await store.nextSeq('update'))}`;
  const stored = await store.getUpdate(updateId);
  if (stored) return { ok: true, updateId, issueKey: stored.issueKey };

  const change: BuildChange = {
    parameters: request.edits,
    components: request.controllerVersion ? { 'aeb-ctrl': request.controllerVersion } : {},
  };
  const created = await createIssueOnce(deps, {
    subject: `update:${updateId}`,
    projectId: plan.projectId,
    body: () =>
      updateIssueBody(plan, { updateId, summary: request.title, approvalName: SAMPLE_APPROVAL.name, changes: changeLines(change) }),
  });
  if (created.state === 'pending-resolution') {
    return {
      ok: false,
      pending: updateId,
      error: `Jira has not confirmed ${updateId} yet. Try again in a minute; nothing is created twice.`,
    };
  }

  if (!(await store.getRevision(updateId, 1))) {
    const seq = 1000 + (await store.nextSeq('build'));
    const build = applyChange(BASELINE, change, `${updateId}-b${seq}`, seq);
    await store.insertRevision({
      updateId,
      revision: 1,
      buildId: build.id,
      buildSeq: seq,
      parameters: build.parameters,
      components: build.components,
      createdBy: deps.actor,
      createdMs: deps.nowMs(),
    });
  }
  await store.insertUpdate(
    { id: updateId, summary: request.title, issueId: created.issue.id, issueKey: created.issue.key, currentRevision: 1 },
    deps.nowMs(),
  );
  await store.audit({ actor: deps.actor, action: 'update-created', subject: updateId, detail: { issueKey: created.issue.key } }, deps.nowMs());
  return { ok: true, updateId, issueKey: created.issue.key };
}
