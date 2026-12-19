// Starting over removes what Warrant stored for the sample so it can be loaded again.
// Approvals people set up themselves are not touched. The
// Jira issues stay: they may hold comments and work that are not Warrant's to delete.

import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import type { JiraPort } from '../jira/port';
import type { Store } from '../store/types';

export interface ResetDeps {
  store: Store;
  jira: JiraPort;
  nowMs: () => number;
  actor: string;
}

export type ResetOutcome = { ok: true; keptIssues: string[] } | { ok: false; error: string };

export async function startOver(deps: ResetDeps): Promise<ResetOutcome> {
  const updates = (await deps.store.listUpdates()).filter((u) => u.approvalId === SAMPLE_APPROVAL_ID);
  const existing = await deps.jira.existing(updates.map((u) => u.issueId));
  const kept = updates.filter((u) => existing.has(u.issueId));
  for (const u of kept) {
    if (!(await deps.jira.canEdit(u.issueId))) {
      return { ok: false, error: `Only someone who can edit every update can start over. You cannot edit ${u.id}.` };
    }
  }
  await deps.store.clear(SAMPLE_APPROVAL_ID);
  await deps.store.audit(
    { actor: deps.actor, action: 'started-over', subject: 'all', detail: { updates: updates.map((u) => u.id) } },
    deps.nowMs(),
  );
  return { ok: true, keptIssues: kept.map((u) => u.issueKey) };
}
