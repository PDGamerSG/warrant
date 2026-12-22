// Before Warrant creates anything, it checks which project and issue type it
// will use and whether Jira requires a field Warrant cannot fill.

import type { JiraPort } from './port';

/** Fields Warrant sets on every issue it creates, and the reporter, which Jira sets to the signed-in user. */
const FILLED = new Set(['project', 'issuetype', 'summary', 'description', 'labels', 'reporter']);

export interface IssuePlan {
  projectId: string;
  projectKey: string;
  projectName: string;
  issueTypeId: string;
  issueTypeName: string;
  /** Whether the create screen has a labels field. */
  labels: boolean;
  /** Names of the required fields found; Warrant fills them or Jira has a default. */
  requiredFields: string[];
}

export type PreflightResult =
  | { ready: true; plan: IssuePlan }
  | { ready: false; reason: string; projectKey: string; blocking: string[] };

export async function runPreflight(jira: JiraPort, projectId: string): Promise<PreflightResult> {
  const project = await jira.getProject(projectId);
  const types = (await jira.listIssueTypes(project.id)).filter((t) => !t.subtask && (t.hierarchyLevel ?? 0) === 0);
  const type =
    types.find((t) => t.name.toLowerCase() === 'task') ?? types.find((t) => t.name.toLowerCase() !== 'epic');
  if (!type) {
    return {
      ready: false,
      reason: `${project.key} has no issue type Warrant can use. Add a Task issue type to the project.`,
      projectKey: project.key,
      blocking: [],
    };
  }

  const fields = await jira.listCreateFields(project.id, type.id);
  const blocking = fields.filter((f) => f.required && !f.hasDefaultValue && !FILLED.has(f.fieldId)).map((f) => f.name);
  if (blocking.length > 0) {
    return {
      ready: false,
      reason: `${type.name} issues in ${project.key} require fields Warrant cannot fill: ${blocking.join(', ')}.`,
      projectKey: project.key,
      blocking,
    };
  }

  return {
    ready: true,
    plan: {
      projectId: project.id,
      projectKey: project.key,
      projectName: project.name,
      issueTypeId: type.id,
      issueTypeName: type.name,
      labels: fields.some((f) => f.fieldId === 'labels'),
      requiredFields: fields.filter((f) => f.required).map((f) => f.name),
    },
  };
}
