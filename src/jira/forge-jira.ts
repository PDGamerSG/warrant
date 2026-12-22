// JiraPort on Forge. Calls run as the signed-in user, so Jira applies that user's
// permissions to each read and write. These run as the app: existing(), which asks whether an
// issue is still there, to tell "deleted" from "no access"; and for the daily check, when no
// user is present, its comments and releasesOf(), which reads the fix versions of updates.

import api, { NeedsAuthenticationError, route } from '@forge/api';
import { adfText } from './adf-text';
import { adf, commentOfWarrant, writtenByWarrant } from './issues';
import {
  JiraError,
  OPERATION_PROPERTY,
  isAmbiguousStatus,
  type AttachmentInfo,
  type CreateField,
  type CreateIssueBody,
  type IssueRef,
  type IssueText,
  type IssueTypeInfo,
  type IssueView,
  type JiraPort,
  type JiraRelease,
  type PlannedIssue,
  type ProjectInfo,
} from './port';
import { openVersions, type FixVersion } from './versions';

type Route = ReturnType<typeof route>;

/** Requests to Jira at the same time. */
const AT_ONCE = 5;

const inGroups = <T>(values: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(values.length / size) }, (_, i) => values.slice(i * size, (i + 1) * size));

/** Work items one search reads. */
const MOST_READ = 300;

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

async function call<T>(method: 'GET' | 'POST' | 'PUT', path: Route, body?: unknown, as: 'user' | 'app' = 'user'): Promise<T> {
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
  // Writing an issue property answers 200 or 201 without a body.
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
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
    return (page.issueTypes ?? page.values ?? []).map((t) => ({ id: t.id, name: t.name, subtask: Boolean(t.subtask), ...(typeof t.hierarchyLevel === 'number' && { hierarchyLevel: t.hierarchyLevel }) }));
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

  async listAttachments(issueIds: string[]): Promise<AttachmentInfo[]> {
    if (issueIds.length === 0) return [];
    const page = await call<{
      issues?: Array<{ id: string; key: string; fields?: { attachment?: Array<{ id: string; filename: string; size: number; created: string }> } }>;
    }>('POST', route`/rest/api/3/issue/bulkfetch`, { issueIdsOrKeys: issueIds.slice(0, 100), fields: ['attachment'] });
    return (page.issues ?? []).flatMap((issue) =>
      (issue.fields?.attachment ?? []).map((a) => ({
        id: String(a.id),
        issueId: issue.id,
        issueKey: issue.key,
        filename: a.filename,
        bytes: a.size,
        created: a.created,
      })),
    );
  }

  async readAttachment(attachmentId: string): Promise<string> {
    if (!SAFE_ID.test(attachmentId)) throw new Error('Invalid attachment ID.');
    // Without the redirect Jira answers with the file itself, so nothing is fetched from another address.
    const response = await api.asUser().requestJira(route`/rest/api/3/attachment/content/${attachmentId}?redirect=false`);
    if (!response.ok) throw new JiraError(describeError(response.status, await response.text()), response.status, false);
    return response.text();
  }

  async attach(issueId: string, file: { name: string; text: string | Uint8Array }): Promise<void> {
    // One file as multipart/form-data, written out by hand: the name is checked and
    // the boundary is random, so neither can end the part early.
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(file.name)) throw new Error('Invalid file name.');
    const boundary = `warrant-${crypto.randomUUID()}`;
    const type = file.name.endsWith('.pdf') ? 'application/pdf' : `${file.name.endsWith('.json') ? 'application/json' : 'text/csv'}; charset=utf-8`;
    const head = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="file"; filename="${file.name}"`,
      `Content-Type: ${type}`,
      '',
      '',
    ].join('\r\n');
    const parts = [head, file.text, `\r\n--${boundary}--\r\n`].map((p) => (typeof p === 'string' ? Buffer.from(p) : p));
    // Forge takes an ArrayBuffer, not a Buffer.
    const body = Uint8Array.from(Buffer.concat(parts)).buffer;
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/attachments`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-Atlassian-Token': 'no-check', 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body,
    });
    if (!response.ok) throw new JiraError(describeError(response.status, await response.text()), response.status, isAmbiguousStatus(response.status));
  }

  async readIssues(ids: string[]): Promise<Map<string, IssueView>> {
    const found = new Map<string, IssueView>();
    // The bulk endpoint takes at most 100 issues and leaves out those the user cannot see.
    for (const pages of inGroups(inGroups(ids, 100), AT_ONCE)) {
      for (const page of await Promise.all(pages.map((some) => this.readPage(some)))) {
        for (const issue of page) found.set(issue.id, issue);
      }
    }
    return found;
  }

  private async readPage(ids: string[]): Promise<IssueView[]> {
    const page = await call<{
      issues?: Array<{ id: string; key: string; fields?: { summary?: string; status?: { name?: string }; project?: { id?: string } } }>;
    }>('POST', route`/rest/api/3/issue/bulkfetch`, { issueIdsOrKeys: ids, fields: ['summary', 'status', 'project'] });
    return (page.issues ?? []).map((issue) => ({
      id: issue.id,
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      status: issue.fields?.status?.name ?? '',
      projectId: issue.fields?.project?.id ?? '',
    }));
  }

  async existing(ids: string[]): Promise<Set<string>> {
    const found = new Set<string>();
    for (const pages of inGroups(inGroups(ids, 100), AT_ONCE)) {
      const read = pages.map((some) => call<{ issues?: Array<{ id: string }> }>('POST', route`/rest/api/3/issue/bulkfetch`, { issueIdsOrKeys: some, fields: ['id'] }, 'app'));
      for (const page of await Promise.all(read)) for (const issue of page.issues ?? []) found.add(issue.id);
    }
    return found;
  }

  async commentsOf(ids: string[]): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    for (const some of inGroups(ids, 100)) {
      const page = await call<{ issues?: Array<{ id: string; fields?: { comment?: { comments?: Array<{ body?: unknown; created?: string }> } } }> }>(
        'POST',
        route`/rest/api/3/issue/bulkfetch`,
        { issueIdsOrKeys: some, fields: ['comment'] },
      );
      for (const issue of page.issues ?? []) {
        const all = [...(issue.fields?.comment?.comments ?? [])].sort((a, b) => (a.created ?? '').localeCompare(b.created ?? ''));
        found.set(issue.id, all.map((c) => adfText(c.body)).filter((t) => t && !commentOfWarrant(t)));
      }
    }
    return found;
  }

  async releasesOf(ids: string[]): Promise<Map<string, JiraRelease[]>> {
    const found = new Map<string, JiraRelease[]>();
    for (const pages of inGroups(inGroups(ids, 100), AT_ONCE)) {
      const read = pages.map((some) =>
        call<{ issues?: Array<{ id: string; fields?: { fixVersions?: FixVersion[] } }> }>('POST', route`/rest/api/3/issue/bulkfetch`, { issueIdsOrKeys: some, fields: ['fixVersions'] }, 'app'),
      );
      for (const page of await Promise.all(read)) for (const issue of page.issues ?? []) found.set(issue.id, openVersions(issue.fields?.fixVersions));
    }
    return found;
  }

  async readText(issueIdOrKey: string): Promise<IssueText | null> {
    if (!SAFE_ID.test(issueIdOrKey)) return null;
    try {
      const issue = await call<{ id: string; key: string; fields?: { summary?: string; description?: unknown; project?: { id?: string } } }>(
        'GET',
        route`/rest/api/3/issue/${issueIdOrKey}?fields=summary,description,project`,
      );
      return {
        id: issue.id,
        key: issue.key,
        projectId: issue.fields?.project?.id ?? '',
        summary: issue.fields?.summary ?? '',
        text: adfText(issue.fields?.description),
      };
    } catch (error) {
      if (error instanceof JiraError && (error.status === 404 || error.status === 403)) return null;
      throw error;
    }
  }

  planned(projectIds: string[]): Promise<{ issues: PlannedIssue[]; more: boolean }> {
    return this.search(projectIds, 'fixVersion in unreleasedVersions()');
  }

  naming(projectIds: string[], names: string[]): Promise<{ issues: PlannedIssue[]; more: boolean }> {
    const safe = names.filter((n) => /^[A-Za-z0-9 ._-]+$/.test(n));
    if (safe.length === 0) return Promise.resolve({ issues: [], more: false });
    return this.search(projectIds, `statusCategory != Done AND (${safe.map((n) => `text ~ "\\"${n}\\""`).join(' OR ')})`);
  }

  /** Work items of some spaces with their text, the newest first. */
  private async search(projectIds: string[], condition: string): Promise<{ issues: PlannedIssue[]; more: boolean }> {
    const ids = projectIds.filter((id) => /^\d+$/.test(id));
    if (ids.length === 0) return { issues: [], more: false };
    const issues: PlannedIssue[] = [];
    let nextPageToken: string | undefined;
    do {
      const page = await call<{
        issues?: Array<{
          id: string;
          key: string;
          fields?: { summary?: string; description?: unknown; project?: { id?: string }; fixVersions?: FixVersion[] };
          properties?: Record<string, unknown>;
        }>;
        nextPageToken?: string;
      }>('POST', route`/rest/api/3/search/jql`, {
        jql: `project in (${ids.join(', ')}) AND ${condition} ORDER BY created DESC`,
        fields: ['summary', 'description', 'project', 'fixVersions'],
        properties: [OPERATION_PROPERTY],
        maxResults: 100,
        ...(nextPageToken && { nextPageToken }),
      });
      for (const issue of page.issues ?? []) {
        issues.push({
          id: issue.id,
          key: issue.key,
          projectId: issue.fields?.project?.id ?? '',
          summary: issue.fields?.summary ?? '',
          text: adfText(issue.fields?.description),
          written: writtenByWarrant(issue.fields?.summary ?? '', issue.properties),
          releases: openVersions(issue.fields?.fixVersions),
        });
      }
      nextPageToken = page.nextPageToken;
    } while (nextPageToken && issues.length < MOST_READ);
    return { issues, more: nextPageToken !== undefined };
  }

  async readProperty(issueId: string, key: string): Promise<unknown> {
    try {
      return (await call<{ value?: unknown }>('GET', route`/rest/api/3/issue/${issueId}/properties/${key}`)).value ?? null;
    } catch (error) {
      if (error instanceof JiraError && error.status === 404) return null;
      throw error;
    }
  }

  async setProperty(issueId: string, key: string, value: unknown): Promise<void> {
    await call('PUT', route`/rest/api/3/issue/${issueId}/properties/${key}`, value);
  }

  async canEdit(issueId: string): Promise<boolean> {
    const answer = await call<{ permissions?: { EDIT_ISSUES?: { havePermission?: boolean } } }>(
      'GET',
      route`/rest/api/3/mypermissions?permissions=EDIT_ISSUES&issueId=${issueId}`,
    );
    return answer.permissions?.EDIT_ISSUES?.havePermission === true;
  }
}
