// JiraPort on Forge. Every call runs as the signed-in user, so Jira applies
// that user's permissions to each read and write.

import api, { route } from '@forge/api';
import { adf } from './issues';
import {
  JiraError,
  OPERATION_PROPERTY,
  isAmbiguousStatus,
  type CreateField,
  type CreateIssueBody,
  type IssueRef,
  type IssueTypeInfo,
  type JiraPort,
  type ProjectInfo,
} from './port';

type Route = ReturnType<typeof route>;

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

function describeError(status: number, text: string): string {
  try {
    const body = JSON.parse(text) as { errorMessages?: string[]; errors?: Record<string, string> };
    const parts = [...(body.errorMessages ?? []), ...Object.entries(body.errors ?? {}).map(([k, v]) => `${k}: ${v}`)];
    if (parts.length > 0) return `Jira ${status}: ${parts.join('; ')}`;
  } catch {
    // Not JSON; fall through.
  }
  return `Jira ${status}: ${text.slice(0, 200) || 'no details'}`;
}

async function call<T>(method: 'GET' | 'POST', path: Route, body?: unknown): Promise<T> {
  let response;
  try {
    response = await api.asUser().requestJira(path, {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw new JiraError(`Jira did not answer: ${error instanceof Error ? error.message : String(error)}`, null, true);
  }
  if (!response.ok) {
    throw new JiraError(describeError(response.status, await response.text()), response.status, isAmbiguousStatus(response.status));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export class ForgeJira implements JiraPort {
  async getProject(projectIdOrKey: string): Promise<ProjectInfo> {
    const p = await call<{ id: string; key: string; name: string }>('GET', route`/rest/api/3/project/${projectIdOrKey}`);
    return { id: p.id, key: p.key, name: p.name };
  }

  async listIssueTypes(projectId: string): Promise<IssueTypeInfo[]> {
    const page = await call<{ issueTypes?: IssueTypeInfo[]; values?: IssueTypeInfo[] }>(
      'GET',
      route`/rest/api/3/issue/createmeta/${projectId}/issuetypes?maxResults=50`,
    );
    return (page.issueTypes ?? page.values ?? []).map((t) => ({ id: t.id, name: t.name, subtask: Boolean(t.subtask) }));
  }

  async listCreateFields(projectId: string, issueTypeId: string): Promise<CreateField[]> {
    const page = await call<{ fields?: CreateField[]; values?: CreateField[] }>(
      'GET',
      route`/rest/api/3/issue/createmeta/${projectId}/issuetypes/${issueTypeId}?maxResults=200`,
    );
    return (page.fields ?? page.values ?? []).map((f) => ({
      fieldId: f.fieldId,
      name: f.name,
      required: Boolean(f.required),
      hasDefaultValue: Boolean(f.hasDefaultValue),
    }));
  }

  async createIssue(body: CreateIssueBody): Promise<IssueRef> {
    const created = await call<{ id: string; key: string }>('POST', route`/rest/api/3/issue`, body);
    return { id: created.id, key: created.key };
  }

  async findByOperation(projectId: string, operationId: string): Promise<IssueRef[]> {
    if (!SAFE_ID.test(projectId) || !SAFE_ID.test(operationId)) throw new Error('Invalid project or operation ID.');
    const jql = `project = ${projectId} AND issue.property['${OPERATION_PROPERTY}'].operationId = "${operationId}"`;
    const page = await call<{ issues?: Array<{ id: string; key: string }> }>('POST', route`/rest/api/3/search/jql`, {
      jql,
      fields: ['summary'],
      maxResults: 5,
    });
    return (page.issues ?? []).map((i) => ({ id: i.id, key: i.key }));
  }

  async addComment(issueId: string, text: string): Promise<void> {
    await call('POST', route`/rest/api/3/issue/${issueId}/comment`, { body: adf([text]) });
  }
}
