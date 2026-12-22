// Who can see and change an update. Warrant has no roles of its own: the Jira
// issue behind the update decides. Anyone who can open it sees the review, and
// anyone who can edit it acts as the reviewer.

import type { JiraPort } from '../jira/port';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import type { Store, StoredUpdate } from '../store/types';

export interface AccessDeps {
  store: Store;
  jira: JiraPort;
}

export type Opened = { ok: true; canEdit: boolean } | { ok: false; error: string; deleted?: true };

/**
 * An update is as visible as the Jira issues behind it: its own, and the one of the
 * approval it is assessed against, because the review shows that approval's runs.
 */
export async function openUpdate(deps: AccessDeps, updateId: string): Promise<Opened> {
  const update = await deps.store.getUpdate(updateId);
  if (!update) return { ok: true, canEdit: false };
  const approval = await approvalIssue(deps.store, update.approvalId);
  const behind = [
    { id: update.issueId, key: update.issueKey, of: updateId },
    ...(approval ? [{ id: approval.issueId, key: approval.issueKey, of: `approval ${approval.id}` }] : []),
  ];
  const visible = await deps.jira.readIssues(behind.map((i) => i.id));
  for (const issue of behind) {
    if (visible.has(issue.id)) continue;
    if (!(await deps.jira.existing([issue.id])).has(issue.id)) {
      const remedy = approval ? '' : ' Start over to load the sample again.';
      return { ok: false, deleted: true, error: `${issue.key}, the Jira issue behind ${issue.of}, was deleted.${remedy}` };
    }
    return { ok: false, error: `You cannot open the Jira issue behind ${issue.of}. Ask for access to its space.` };
  }
  return { ok: true, canEdit: await deps.jira.canEdit(update.issueId) };
}

/** The Jira issue of an approval someone set up. The bundled sample has none. */
async function approvalIssue(store: Store, approvalId: string) {
  return approvalId === SAMPLE_APPROVAL_ID ? null : ((await store.listApprovals()).find((a) => a.id === approvalId) ?? null);
}

/** The updates among these that the signed-in user can open, with the key their work item has now: it changes when the item moves to another space. */
export async function visibleUpdates(deps: AccessDeps, updates: StoredUpdate[]): Promise<StoredUpdate[]> {
  if (updates.length === 0) return [];
  const approvals = new Map((await deps.store.listApprovals()).map((a) => [a.id, a.issueId]));
  const visible = await deps.jira.readIssues([...new Set([...updates.map((u) => u.issueId), ...approvals.values()])]);
  return updates.flatMap((u) => {
    const approval = approvals.get(u.approvalId);
    const issue = visible.get(u.issueId);
    return issue && (approval === undefined || visible.has(approval)) ? [{ ...u, issueKey: issue.key }] : [];
  });
}

export type Reviewer = { ok: true } | { ok: false; error: string };

export async function reviewerFor(deps: AccessDeps, updateId: string): Promise<Reviewer> {
  const update = await deps.store.getUpdate(updateId);
  if (!update) return { ok: false, error: `${updateId} is not loaded. Load the sample first.` };
  const opened = await openUpdate(deps, updateId);
  if (!opened.ok) return { ok: false, error: opened.error };
  return opened.canEdit ? { ok: true } : { ok: false, error: `Only people who can edit ${update.issueKey} can change ${updateId}.` };
}

/**
 * Who may change what every update of an approval rests on: whoever can edit the
 * approval's issue. The sample has none, so there it takes every update's issue.
 */
export async function approvalEditor(deps: AccessDeps, approvalId: string): Promise<Reviewer> {
  const approval = await approvalIssue(deps.store, approvalId);
  if (approval) {
    return (await deps.jira.canEdit(approval.issueId))
      ? { ok: true }
      : { ok: false, error: `Only people who can edit ${approval.issueKey} can change approval ${approvalId}.` };
  }
  if (approvalId !== SAMPLE_APPROVAL_ID) return { ok: false, error: `${approvalId} does not exist.` };
  const updates = (await deps.store.listUpdates()).filter((u) => u.approvalId === approvalId);
  if (updates.length === 0) return { ok: false, error: 'Load the sample first.' };
  const existing = await deps.jira.existing(updates.map((u) => u.issueId));
  for (const u of updates.filter((x) => existing.has(x.issueId))) {
    if (!(await deps.jira.canEdit(u.issueId))) {
      return { ok: false, error: `This changes every update of the approval, and you cannot edit ${u.id}.` };
    }
  }
  return { ok: true };
}
