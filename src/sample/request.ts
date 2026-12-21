// A change request that comes with the sample: an ordinary Jira work item, as an engineer
// would write one. It carries no mark of Warrant, so it is there to be read and assessed.

import { SAMPLE_APPROVAL_ID, operationSubject } from '../approvals/subjects';
import type { CreateOnceDeps } from '../jira/create-once';
import { adf } from '../jira/issues';
import { JiraError } from '../jira/port';
import type { IssuePlan } from '../jira/preflight';

const SUBJECT = operationSubject('request', SAMPLE_APPROVAL_ID, 'warning');

const SUMMARY = 'Warn the driver earlier in city traffic';
const TEXT = [
  'Drivers say that the warning comes too late in city traffic.',
  'Change the warning lead time from 2.0 s to 2.2 s.',
  'This is a fictional change request to try Warrant on. In the ••• menu of this work item, choose Assess braking tests.',
];

/** Creates it once. The sample works without it, so a refusal by Jira stops nothing. */
export async function loadSampleRequest(deps: CreateOnceDeps, plan: IssuePlan): Promise<void> {
  const { store, jira } = deps;
  const { record, fresh } = await store.claimOperation(SUBJECT, deps.newId(), deps.nowMs());
  // Without a mark a lost answer cannot be looked up again. Better none than two.
  if (!fresh && record.state !== 'failed') return;
  try {
    const issue = await jira.createIssue({
      fields: {
        project: { id: plan.projectId },
        issuetype: { id: plan.issueTypeId },
        summary: SUMMARY,
        description: adf(TEXT),
        ...(plan.labels ? { labels: ['warrant-sample'] } : {}),
      },
      properties: [],
    });
    await store.updateOperation(record.id, { state: 'created', issueId: issue.id, issueKey: issue.key }, deps.nowMs());
  } catch (error) {
    if (!(error instanceof JiraError)) throw error;
    await store.updateOperation(record.id, { state: error.ambiguous ? 'pending-resolution' : 'failed' }, deps.nowMs());
  }
}

/** Where it is, and the update it became. Null when there is none the user can open. */
export async function sampleRequest({ store, jira }: Pick<CreateOnceDeps, 'store' | 'jira'>): Promise<{ issueKey: string; updateId: string | null } | null> {
  const record = await store.getOperation(SUBJECT);
  if (!record?.issueId || !record.issueKey) return null;
  const { issueId, issueKey } = record;
  if (!(await jira.readIssues([issueId])).has(issueId)) return null;
  return { issueKey, updateId: (await store.listUpdates()).find((u) => u.issueId === issueId)?.id ?? null };
}
