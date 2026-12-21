// Fake Jira that can lose responses, lag its search index and reject requests.

import { adfText } from '../../src/jira/adf-text';
import {
  JiraError,
  OPERATION_PROPERTY,
  type CreateField,
  type CreateIssueBody,
  type IssueRef,
  type IssueText,
  type IssueView,
  type IssueTypeInfo,
  type JiraPort,
  type PlannedIssue,
  type ProjectInfo,
} from '../../src/jira/port';
import { commentOfWarrant, writtenByWarrant } from '../../src/jira/issues';
import { openVersions, type FixVersion } from '../../src/jira/versions';

export interface FakeIssue extends IssueRef {
  fields: Record<string, unknown>;
  properties: Record<string, unknown>;
  comments: string[];
  files: Array<{ id: string; name: string; text: string; created: string }>;
  indexed: boolean;
}

export class FakeJira implements JiraPort {
  project: ProjectInfo = { id: '10000', key: 'KAN', name: 'AEB Validation' };
  issueTypes: IssueTypeInfo[] = [
    { id: '10001', name: 'Epic', subtask: false },
    { id: '10002', name: 'Task', subtask: false },
    { id: '10003', name: 'Subtask', subtask: true },
  ];
  fields: CreateField[] = [
    { fieldId: 'project', name: 'Project', required: true, hasDefaultValue: false },
    { fieldId: 'issuetype', name: 'Issue type', required: true, hasDefaultValue: false },
    { fieldId: 'summary', name: 'Summary', required: true, hasDefaultValue: false },
    { fieldId: 'description', name: 'Description', required: false, hasDefaultValue: false },
    { fieldId: 'labels', name: 'Labels', required: false, hasDefaultValue: false },
    { fieldId: 'reporter', name: 'Reporter', required: true, hasDefaultValue: true },
  ];
  issues: FakeIssue[] = [];
  createCalls = 0;

  /** Next create succeeds in Jira but the response is lost. */
  loseNextResponse = false;
  /** Next create is rejected before anything is created. */
  rejectNext: JiraError | null = null;
  /** New issues are not searchable until indexAll() runs. */
  lagIndex = false;
  /** Issue ids the viewer cannot open. */
  hidden = new Set<string>();
  /** Issue ids deleted in Jira. */
  deleted = new Set<string>();
  /** Issue ids the viewer can open but not edit. */
  readOnly = new Set<string>();

  async getProject(): Promise<ProjectInfo> {
    return this.project;
  }

  async listSpaces(): Promise<ProjectInfo[]> {
    return [this.project];
  }

  async listIssueTypes(): Promise<IssueTypeInfo[]> {
    return this.issueTypes;
  }

  async listCreateFields(): Promise<CreateField[]> {
    return this.fields;
  }

  async createIssue(body: CreateIssueBody): Promise<IssueRef> {
    this.createCalls += 1;
    if (this.rejectNext) {
      const error = this.rejectNext;
      this.rejectNext = null;
      throw error;
    }
    const n = this.issues.length + 1;
    const issue: FakeIssue = {
      id: String(20000 + n),
      key: `${this.project.key}-${n}`,
      fields: body.fields,
      properties: Object.fromEntries(body.properties.map((p) => [p.key, p.value])),
      comments: [],
      files: [],
      indexed: !this.lagIndex,
    };
    this.issues.push(issue);
    if (this.loseNextResponse) {
      this.loseNextResponse = false;
      throw new JiraError('socket hang up', null, true);
    }
    return { id: issue.id, key: issue.key };
  }

  async findByOperation(operationId: string): Promise<IssueRef[]> {
    return this.issues
      .filter((i) => i.indexed && (i.properties[OPERATION_PROPERTY] as { operationId?: string })?.operationId === operationId)
      .map((i) => ({ id: i.id, key: i.key }));
  }

  async addComment(issueId: string, text: string | string[]): Promise<void> {
    const issue = this.issues.find((i) => i.id === issueId && !this.deleted.has(i.id));
    if (!issue) throw new JiraError('Issue does not exist', 404, false);
    issue.comments.push([text].flat().join('\n'));
  }

  async listAttachments(issueIds: string[]) {
    return this.issues
      .filter((i) => issueIds.includes(i.id) && !this.hidden.has(i.id) && !this.deleted.has(i.id))
      .flatMap((i) => i.files.map((f) => ({ id: f.id, issueId: i.id, issueKey: i.key, filename: f.name, bytes: f.text.length, created: f.created })));
  }

  async readAttachment(id: string): Promise<string> {
    const file = this.issues.flatMap((i) => i.files).find((f) => f.id === id);
    if (!file) throw new JiraError('Attachment does not exist', 404, false);
    return file.text;
  }

  private fileNo = 0;
  async attach(issueId: string, { name, text }: { name: string; text: string | Uint8Array }): Promise<void> {
    const issue = this.issues.find((i) => i.id === issueId && !this.deleted.has(i.id));
    if (!issue) throw new JiraError('Issue does not exist', 404, false);
    this.fileNo += 1;
    const file = { name, text: typeof text === 'string' ? text : Buffer.from(text).toString('latin1') };
    issue.files.push({ id: `f${this.fileNo}`, ...file, created: `2026-12-01T10:00:${String(this.fileNo).padStart(2, '0')}.000Z` });
  }

  async commentsOf(ids: string[]): Promise<Map<string, string[]>> {
    const open = this.issues.filter((i) => ids.includes(i.id) && !this.hidden.has(i.id) && !this.deleted.has(i.id));
    return new Map(open.map((i) => [i.id, i.comments.filter((c) => !commentOfWarrant(c))]));
  }

  async releasesOf(ids: string[]) {
    const there = this.issues.filter((i) => ids.includes(i.id) && !this.deleted.has(i.id));
    return new Map(there.map((i) => [i.id, openVersions(i.fields.fixVersions as FixVersion[] | undefined)]));
  }

  async readIssues(ids: string[]): Promise<Map<string, IssueView>> {
    const visible = this.issues.filter((i) => ids.includes(i.id) && !this.hidden.has(i.id) && !this.deleted.has(i.id));
    return new Map(visible.map((i) => [i.id, { id: i.id, key: i.key, summary: String(i.fields.summary), status: 'To Do', projectId: this.project.id }]));
  }

  /** Adds an issue someone else wrote, as in a change request. */
  write(summary: string, ...paragraphs: string[]): FakeIssue {
    const n = this.issues.length + 1;
    const content = paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }));
    const issue: FakeIssue = {
      id: String(20000 + n),
      key: `${this.project.key}-${n}`,
      fields: { summary, description: { type: 'doc', version: 1, content } },
      properties: {},
      comments: [],
      files: [],
      indexed: true,
    };
    this.issues.push(issue);
    return issue;
  }

  async readText(idOrKey: string): Promise<IssueText | null> {
    const i = this.issues.find((x) => (x.id === idOrKey || x.key === idOrKey) && !this.hidden.has(x.id) && !this.deleted.has(x.id));
    return i ? { id: i.id, key: i.key, projectId: this.project.id, summary: String(i.fields.summary), text: adfText(i.fields.description) } : null;
  }

  private withText(projectIds: string[]): Array<PlannedIssue & { done: boolean }> {
    return this.issues
      .filter((i) => projectIds.includes(this.project.id) && !this.hidden.has(i.id) && !this.deleted.has(i.id))
      .map((i) => ({
        id: i.id,
        key: i.key,
        projectId: this.project.id,
        summary: String(i.fields.summary),
        text: adfText(i.fields.description),
        written: writtenByWarrant(String(i.fields.summary), i.properties),
        releases: openVersions(i.fields.fixVersions as FixVersion[] | undefined),
        done: i.fields.done === true,
      }));
  }

  async planned(projectIds: string[]): Promise<{ issues: PlannedIssue[]; more: boolean }> {
    return { issues: this.withText(projectIds).filter((i) => i.releases.length > 0), more: false };
  }

  async naming(projectIds: string[], names: string[]): Promise<{ issues: PlannedIssue[]; more: boolean }> {
    const has = (text: string) => names.some((n) => text.toLowerCase().includes(n));
    return { issues: this.withText(projectIds).filter((i) => !i.done && has(`${i.summary}\n${i.text}`)), more: false };
  }

  async readProperty(issueId: string, key: string): Promise<unknown> {
    return this.issues.find((i) => i.id === issueId && !this.deleted.has(i.id))?.properties[key] ?? null;
  }

  async setProperty(issueId: string, key: string, value: unknown): Promise<void> {
    const issue = this.issues.find((i) => i.id === issueId && !this.deleted.has(i.id));
    if (!issue) throw new JiraError('Issue does not exist', 404, false);
    issue.properties[key] = value;
  }

  async existing(ids: string[]): Promise<Set<string>> {
    return new Set(this.issues.filter((i) => ids.includes(i.id) && !this.deleted.has(i.id)).map((i) => i.id));
  }

  async canEdit(issueId: string): Promise<boolean> {
    return this.issues.some((i) => i.id === issueId) && !this.deleted.has(issueId) && !this.hidden.has(issueId) && !this.readOnly.has(issueId);
  }

  indexAll(): void {
    for (const i of this.issues) i.indexed = true;
  }

  byKey(key: string): FakeIssue {
    const issue = this.issues.find((i) => i.key === key);
    if (!issue) throw new Error(`No issue ${key}`);
    return issue;
  }
}
