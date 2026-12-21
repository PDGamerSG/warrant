// The workflow rule: whether Jira may move an update or a re-test task on. An update
// is finished when every case keeps its evidence and the saved assessment is current.
// Work items Warrant did not create always pass.

import { issueSummary } from '../view/issue-summary';
import type { JiraPort } from '../jira/port';
import type { Store } from '../store/types';
import { answerFor, type GateAnswer } from './refusal';

export async function mayMoveOn(store: Store, issueId: string, strict = false): Promise<GateAnswer> {
  const s = await issueSummary(store, issueId);
  if (!s || s.kind === 'approval') return { allowed: true };
  if (s.kind === 'task') {
    return s.stillNeeded
      ? {
          allowed: false,
          why: `Warrant: ${s.caseLabel} is still open for ${s.updateId} (${s.stateLabel.toLowerCase()}). Add the result of the re-test in Warrant first.`,
        }
      : { allowed: true };
  }
  return answerFor(s, strict);
}

/** Set when the approval behind an update or a re-test task was deleted in Jira: then nobody can open the update to finish it. */
async function approvalGone(store: Store, jira: Pick<JiraPort, 'existing'>, issueId: string): Promise<string | null> {
  const updateId = (await store.getUpdateByIssue(issueId))?.id ?? (await store.getTaskByIssue(issueId))?.updateId;
  const update = updateId ? await store.getUpdate(updateId) : null;
  const approval = update && (await store.listApprovals()).find((a) => a.id === update.approvalId);
  if (!approval || (await jira.existing([approval.issueId])).has(approval.issueId)) return null;
  return `Warrant: ${approval.issueKey}, the approval ${updateId} was assessed against, was deleted in Jira, so its evidence can no longer be checked. A Jira admin can take the Warrant rule off this transition.`;
}

/** Forge function behind the `jira:workflowValidator` module. */
export async function workflowAnswer(store: Store, args: { issue?: { id?: string | number } } | undefined, strict = false, jira?: Pick<JiraPort, 'existing'>) {
  const id = args?.issue?.id;
  if (id === undefined) return { result: true };
  const answer = await mayMoveOn(store, String(id), strict);
  if (answer.allowed) return { result: true };
  return { result: false, errorMessage: (jira && (await approvalGone(store, jira, String(id)))) ?? answer.why };
}
