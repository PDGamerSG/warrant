// Who can see and change an update. Warrant has no roles of its own: the Jira
// issue behind the update decides. Anyone who can open it sees the review, and
// anyone who can edit it acts as the reviewer.

import type { JiraPort } from '../jira/port';
import type { Store } from '../store/types';

export interface AccessDeps {
  store: Store;
  jira: JiraPort;
}

export type Opened = { ok: true; canEdit: boolean } | { ok: false; error: string };

export async function openUpdate(deps: AccessDeps, updateId: string): Promise<Opened> {
  const update = await deps.store.getUpdate(updateId);
  if (!update) return { ok: true, canEdit: false };
  const visible = await deps.jira.readIssues([update.issueId]);
  if (!visible.has(update.issueId)) return { ok: false, error: `You cannot open the Jira issue behind ${updateId}.` };
  return { ok: true, canEdit: await deps.jira.canEdit(update.issueId) };
}

export type Reviewer = { ok: true } | { ok: false; error: string };

export async function reviewerFor(deps: AccessDeps, updateId: string): Promise<Reviewer> {
  const update = await deps.store.getUpdate(updateId);
  if (!update) return { ok: false, error: `${updateId} is not loaded. Load the sample first.` };
  const opened = await openUpdate(deps, updateId);
  if (!opened.ok) return opened;
  return opened.canEdit ? { ok: true } : { ok: false, error: `Only people who can edit ${update.issueKey} can change ${updateId}.` };
}
