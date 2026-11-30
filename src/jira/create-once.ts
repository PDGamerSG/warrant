// Creates a Jira issue at most once per subject, even when a response is lost.
//
// 1. An operation record is written (pending) before the Jira call.
// 2. The issue is created with a marker property naming the operation, in the
//    same request, so an issue never exists without its marker.
// 3. After an ambiguous failure, or when another call left the record pending,
//    the marker is searched first. If it is not found and the search index may
//    still be catching up, the outcome stays "pending resolution" and nothing is
//    created. Only after SETTLE_MS without a match is the create retried, under
//    the same operation ID.

import type { Store } from '../store/types';
import { JiraError, OPERATION_PROPERTY, type CreateIssueBody, type IssueRef, type JiraPort } from './port';

/** How long after the last attempt a missing marker counts as proof that nothing was created. */
export const SETTLE_MS = 10 * 60 * 1000;

export interface CreateOnceDeps {
  store: Store;
  jira: JiraPort;
  nowMs: () => number;
  newId: () => string;
}

export interface CreateOnceRequest {
  subject: string;
  projectId: string;
  body: (operationId: string) => CreateIssueBody;
}

export type CreateOnceOutcome =
  | { state: 'created'; operationId: string; issue: IssueRef; reused: boolean }
  | { state: 'pending-resolution'; operationId: string };

export async function createIssueOnce(deps: CreateOnceDeps, request: CreateOnceRequest): Promise<CreateOnceOutcome> {
  const { store, jira } = deps;
  const { record, fresh } = await store.claimOperation(request.subject, deps.newId(), deps.nowMs());
  const operationId = record.id;

  if (record.state === 'created' && record.issueId && record.issueKey) {
    return { state: 'created', operationId, issue: { id: record.issueId, key: record.issueKey }, reused: true };
  }

  if (!fresh && record.state !== 'failed') {
    const found = await jira.findByOperation(request.projectId, operationId);
    const issue = found.sort((a, b) => Number(a.id) - Number(b.id))[0];
    if (issue) {
      await store.updateOperation(operationId, { state: 'created', issueId: issue.id, issueKey: issue.key }, deps.nowMs());
      return { state: 'created', operationId, issue, reused: true };
    }
    if (deps.nowMs() - record.updatedMs < SETTLE_MS) {
      if (record.state !== 'pending-resolution') {
        await store.updateOperation(operationId, { state: 'pending-resolution' }, record.updatedMs);
      }
      return { state: 'pending-resolution', operationId };
    }
  }

  if (!fresh) await store.updateOperation(operationId, { state: 'pending' }, deps.nowMs());
  const body = request.body(operationId);
  const withMarker: CreateIssueBody = {
    fields: body.fields,
    properties: [...body.properties, { key: OPERATION_PROPERTY, value: { operationId } }],
  };

  try {
    const issue = await jira.createIssue(withMarker);
    await store.updateOperation(operationId, { state: 'created', issueId: issue.id, issueKey: issue.key }, deps.nowMs());
    return { state: 'created', operationId, issue, reused: false };
  } catch (error) {
    if (error instanceof JiraError && !error.ambiguous) {
      await store.updateOperation(operationId, { state: 'failed' }, deps.nowMs());
      throw error;
    }
    await store.updateOperation(operationId, { state: 'pending-resolution' }, deps.nowMs());
    return { state: 'pending-resolution', operationId };
  }
}
