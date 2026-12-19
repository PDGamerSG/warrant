// JiraPort on Forge. Calls run as the signed-in user, so Jira applies that user's
// permissions to each read and write. Two things run as the app: existing(), which asks
// whether an issue is still there, to tell "deleted" from "no access", and the comments
// of the daily check, when no user is present.

import api, { NeedsAuthenticationError, route } from '@forge/api';
import { adf } from './issues';
import {
  JiraError,
  OPERATION_PROPERTY,
  isAmbiguousStatus,
  type CreateField,
  type CreateIssueBody,
  type IssueRef,
  type IssueTypeInfo,
  type IssueView,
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

async function call<T>(method: 'GET' | 'POST', path: Route, body?: unknown, as: 'user' | 'app' = 'user'): Promise<T> {
  let response;
  try {
    response = await (as === 'user' ? api.asUser() : api.asApp()).requestJira(path, {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    // Forge turns this one into its "allow access" prompt, but only if it stays uncaught.
    if (error instanceof NeedsAuthenticationError) throw error;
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

  async listSpaces(): Promise<ProjectInfo[]> {
    const page = await call<{ values?: ProjectInfo[] }>('GET', route`/rest/api/3/project/search?action=create&orderBy=name&maxResults=100`);
    return (page.values ?? []).map((p) => ({ id: p.id, key: p.key, name: p.name }));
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

  async findByOperation(operationId: string): Promise<IssueRef[]> {
    if (!SAFE_ID.test(operationId)) throw new Error('Invalid operation ID.');
    const jql = `issue.property['${OPERATION_PROPERTY}'].operationId = "${operationId}"`;
    const page = await call<{ issues?: Array<{ id: string; key: string }> }>('POST', route`/rest/api/3/search/jql`, {
      jql,
      fields: ['summary'],
      maxResults: 5,
    });
    return (page.issues ?? []).map((i) => ({ id: i.id, key: i.key }));
  }

  async addComment(issueId: string, text: string | string[], as: 'user' | 'app' = 'user'): Promise<void> {
    await call('POST', route`/rest/api/3/issue/${issueId}/comment`, { body: adf([text].flat()) }, as);
  }

  async readIssues(ids: string[]): Promise<Map<string, IssueView>> {
    const found = new Map<string, IssueView>();
    // The bulk endpoint takes at most 100 issues and leaves out those the user cannot see.
    for (let i = 0; i < ids.length; i += 100) {
      const page = await call<{
        issues?: Array<{ id: string; key: string; fields?: { summary?: string; status?: { name?: string }; project?: { id?: string } } }>;
      }>('POST', route`/rest/api/3/issue/bulkfetch`, {
        issueIdsOrKeys: ids.slice(i, i + 100),
        fields: ['summary', 'status', 'project'],
      });
      for (const issue of page.issues ?? []) {
        found.set(issue.id, {
          id: issue.id,
          key: issue.key,
          summary: issue.fields?.summary ?? '',
          status: issue.fields?.status?.name ?? '',
          projectId: issue.fields?.project?.id ?? '',
        });
      }
    }
    return found;
  }

  async existing(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const page = await call<{ issues?: Array<{ id: string }> }>(
      'POST',
      route`/rest/api/3/issue/bulkfetch`,
      { issueIdsOrKeys: ids.slice(0, 100), fields: ['id'] },
      'app',
    );
    return new Set((page.issues ?? []).map((i) => i.id));
  }

  async canEdit(issueId: string): Promise<boolean> {
    const answer = await call<{ permissions?: { EDIT_ISSUES?: { havePermission?: boolean } } }>(
      'GET',
      route`/rest/api/3/mypermissions?permissions=EDIT_ISSUES&issueId=${issueId}`,
    );
    return answer.permissions?.EDIT_ISSUES?.havePermission === true;
  }
}
