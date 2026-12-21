// Fields and properties of the issues Warrant creates. Plain text only, as
// Atlassian Document Format paragraphs.

import type { Catalog } from '../approvals/catalog';
import type { ApprovalCheck } from '../approvals/setup';
import { OPERATION_PROPERTY, type CreateIssueBody } from './port';
import type { IssuePlan } from './preflight';

export const UPDATE_PROPERTY = 'warrant-update';
export const TASK_PROPERTY = 'warrant-task';
export const APPROVAL_PROPERTY = 'warrant-approval';

/** Whether Warrant wrote a comment. Each of them starts with its name, or with the name of an assessment. */
export const commentOfWarrant = (text: string): boolean => /^(?:Warrant: |UN R156 assessment U-|U-\d+-A\d+[.\w-]* is UN R156)/.test(text);

/** Whether Warrant wrote a work item. One that people wrote and had tracked carries the same mark, but not such a title. */
export const writtenByWarrant = (summary: string, properties: Record<string, unknown> | undefined): boolean =>
  properties?.[OPERATION_PROPERTY] !== undefined && /^(?:U-\d+ (?:·|re-test:)|A-\d+ ·)/.test(summary);

export function adf(lines: string[]) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  };
}

function baseFields(plan: IssuePlan, summary: string, lines: string[], label: string): Record<string, unknown> {
  return {
    project: { id: plan.projectId },
    issuetype: { id: plan.issueTypeId },
    summary,
    description: adf(lines),
    ...(plan.labels ? { labels: ['warrant', label] } : {}),
  };
}

export interface UpdateIssueInput {
  updateId: string;
  summary: string;
  approvalName: string;
  regulation: string;
  changes: string[];
  /** The updates this one puts together in one release. */
  combines?: Array<{ id: string; issueKey: string }>;
  /** True for the bundled sample, whose results are invented. */
  sample: boolean;
}

export function updateIssueBody(plan: IssuePlan, u: UpdateIssueInput): CreateIssueBody {
  return {
    fields: baseFields(
      plan,
      `${u.updateId} · ${u.summary}`,
      [
        `Software update tracked by Warrant against ${u.approvalName}.`,
        ...(u.combines ? [`Combines ${u.combines.map((c) => `${c.id} (${c.issueKey})`).join(', ')} in one release.`] : []),
        ...u.changes.map((c) => `Change: ${c}.`),
        `Open Warrant in this space to see which ${u.regulation} tests still count and which need new runs.`,
        ...(u.sample ? ['Sample data: every test result behind this update is fictional.'] : []),
      ],
      'warrant-update',
    ),
    properties: [{ key: UPDATE_PROPERTY, value: { updateId: u.updateId } }],
  };
}

export interface ApprovalIssueInput {
  approvalId: string;
  catalog: Catalog;
  check: ApprovalCheck;
}

export function approvalIssueBody(plan: IssuePlan, { approvalId, catalog, check }: ApprovalIssueInput): CreateIssueBody {
  const { approval, baseline } = catalog;
  return {
    fields: baseFields(
      plan,
      `${approvalId} · ${approval.name}`,
      [
        `Approval tracked by Warrant: ${approval.regulation}, ${approval.series} series, Supplement ${approval.supplement}${approval.approvalNumber ? `, number ${approval.approvalNumber}` : ''}.`,
        `Vehicle: ${approval.vehicleVariant}. Test plan: ${approval.testPlanRevision}. RXSWIN: ${approval.rxswin}. Approved software: ${baseline.id}.`,
        `${check.cases} tests, ${check.runs} runs, ${check.complete} tests with a complete pair of runs.`,
        'Whoever can open this work item can see the approval and its runs in Warrant. Whoever can edit it can add or withdraw assumptions.',
      ],
      'warrant-approval',
    ),
    properties: [{ key: APPROVAL_PROPERTY, value: { approvalId } }],
  };
}

export interface TaskIssueInput {
  updateId: string;
  updateIssueKey: string;
  caseId: string;
  caseLabel: string;
  regulation: string;
  paragraphs: string[];
  revision: number;
  buildId: string;
  vehicleVariant: string;
  testPlanRevision: string;
  reason: string;
  /** What closes the case, in one sentence. */
  toClose: string;
}

export function taskIssueBody(plan: IssuePlan, t: TaskIssueInput): CreateIssueBody {
  return {
    fields: baseFields(
      plan,
      `${t.updateId} re-test: ${t.caseLabel}`,
      [
        `Re-test for update ${t.updateId} (${t.updateIssueKey}), revision ${t.revision}.`,
        `Case: ${t.caseLabel}. ${t.regulation} paragraphs ${t.paragraphs.join(', ')}.`,
        `Build to test: ${t.buildId}. Vehicle variant: ${t.vehicleVariant}. Test plan: ${t.testPlanRevision}.`,
        `Why: ${t.reason}`,
        t.toClose,
        'Created by Warrant when the reviewer confirmed re-test tasks. Closing this task does not settle the test; only a result added in Warrant does.',
      ],
      'warrant-retest',
    ),
    properties: [{ key: TASK_PROPERTY, value: { updateId: t.updateId, caseId: t.caseId } }],
  };
}
