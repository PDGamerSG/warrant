// Assessing a change the sample does not contain: one Jira issue, one stored update,
// one first revision. A retry after a lost answer finishes the same update.

import { applyChange, type BuildChange } from '../engine/revision';
import type { ParamValue } from '../engine/types';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
import { updateIssueBody } from '../jira/issues';
import type { IssueRef } from '../jira/port';
import type { IssuePlan } from '../jira/preflight';
import type { Catalog } from '../approvals/catalog';
import { revisionBase } from '../approvals/load';
import { SAMPLE_APPROVAL_ID, operationSubject } from '../approvals/subjects';
import { SAMPLE_UPDATES } from '../sample/aeb-sample';
import type { Store } from '../store/types';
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
  const updateId = request.retryOf ?? (await nextUpdateId(store));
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
        regulation: catalog.approval.regulation,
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

  await storeFirstRevision(deps, catalog, change, { id: updateId, summary: request.title, issue: created.issue });
  return { ok: true, updateId, issueKey: created.issue.key };
}

/** The next free update number. */
export const nextUpdateId = async (store: Store): Promise<string> => `U-${FIRST_FREE + (await store.nextSeq('update'))}`;

/** Stores an update and its first revision behind a Jira issue that exists. Safe to repeat. */
export async function storeFirstRevision(
  deps: { store: Store; nowMs: () => number; actor: string },
  catalog: Catalog,
  change: BuildChange,
  update: { id: string; summary: string; issue: IssueRef },
): Promise<void> {
  const { store } = deps;
  if (!(await store.getRevision(update.id, 1))) {
    const seq = 1000 + (await store.nextSeq('build'));
    const build = applyChange(catalog.baseline, change, `${update.id}-b${seq}`, seq);
    await store.insertRevision(
      {
        updateId: update.id,
        revision: 1,
        fromBuildId: catalog.baseline.id,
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
    { id: update.id, approvalId: catalog.approval.id, summary: update.summary, issueId: update.issue.id, issueKey: update.issue.key, currentRevision: 1 },
    deps.nowMs(),
  );
  await store.audit(
    { actor: deps.actor, action: 'update-created', subject: update.id, updateId: update.id, detail: { issueKey: update.issue.key } },
    deps.nowMs(),
  );
}
