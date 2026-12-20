// Assessing a change the sample does not contain: one Jira issue, one stored update,
// one first revision. A retry after a lost answer finishes the same update.

import { applyChange, type BuildChange } from '../engine/revision';
import type { ParamValue } from '../engine/types';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
import { updateIssueBody } from '../jira/issues';
import type { IssuePlan } from '../jira/preflight';
import type { Catalog } from '../approvals/catalog';
import { revisionBase } from '../approvals/load';
import { SAMPLE_APPROVAL_ID, operationSubject } from '../approvals/subjects';
import { SAMPLE_UPDATES } from '../sample/aeb-sample';
import { changeLines } from './describe';

export interface NewUpdate {
  title: string;
  edits: Record<string, ParamValue>;
  /** New versions of changed components, by key. */
  components: Record<string, string>;
  /** The update a lost Jira answer left unfinished. */
  retryOf: string | null;
  /** The updates this one puts together, when it stands for a release. */
  combines?: Array<{ id: string; issueKey: string }>;
}

export type CreateUpdateOutcome =
  | { ok: true; updateId: string; issueKey: string }
  | { ok: false; error: string; pending?: string };

/** Sample updates take the first numbers. */
const FIRST_FREE = Math.max(...SAMPLE_UPDATES.map((u) => Number(u.id.slice(2))));

export async function createUpdate(
  deps: CreateOnceDeps & { actor: string },
  plan: IssuePlan,
  catalog: Catalog,
  request: NewUpdate,
): Promise<CreateUpdateOutcome> {
  const { store } = deps;
  const updateId = request.retryOf ?? `U-${FIRST_FREE + (await store.nextSeq('update'))}`;
  const approvalId = catalog.approval.id;
  const stored = await store.getUpdate(updateId);
  if (stored) return { ok: true, updateId, issueKey: stored.issueKey };

  const change: BuildChange = { parameters: request.edits, components: request.components };
  const created = await createIssueOnce(deps, {
    subject: operationSubject('update', approvalId, updateId),
    projectId: plan.projectId,
    body: () =>
      updateIssueBody(plan, {
        updateId,
        summary: request.title,
        approvalName: catalog.approval.name,
        changes: changeLines(catalog, change),
        ...(request.combines && { combines: request.combines }),
        sample: approvalId === SAMPLE_APPROVAL_ID,
      }),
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
    const build = applyChange(catalog.baseline, change, `${updateId}-b${seq}`, seq);
    await store.insertRevision(
      {
        updateId,
        revision: 1,
        buildId: build.id,
        buildSeq: seq,
        parameters: build.parameters,
        components: build.components,
        createdBy: deps.actor,
        createdMs: deps.nowMs(),
      },
      revisionBase(catalog),
    );
  }
  await store.insertUpdate(
    { id: updateId, approvalId, summary: request.title, issueId: created.issue.id, issueKey: created.issue.key, currentRevision: 1 },
    deps.nowMs(),
  );
  await store.audit({ actor: deps.actor, action: 'update-created', subject: updateId, updateId, detail: { issueKey: created.issue.key } }, deps.nowMs());
  return { ok: true, updateId, issueKey: created.issue.key };
}
