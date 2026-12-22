// The Jira calls Warrant makes. src/jira/forge-jira.ts implements them with
// @forge/api as the signed-in user; tests use a fake.

export interface IssueRef {
  id: string;
  key: string;
}

/** An issue as the signed-in user sees it. */
export interface IssueView extends IssueRef {
  summary: string;
  status: string;
  projectId: string;
}

export interface ProjectInfo {
  id: string;
  key: string;
  name: string;
}

export interface IssueTypeInfo {
  id: string;
  name: string;
  subtask: boolean;
  /** 0 for ordinary work items, above it for epics, whatever a site calls them. */
  hierarchyLevel?: number;
}

export interface CreateField {
  fieldId: string;
  name: string;
  required: boolean;
  hasDefaultValue: boolean;
}

export interface CreateIssueBody {
  fields: Record<string, unknown>;
  properties: Array<{ key: string; value: unknown }>;
}

/** A failed Jira call. Ambiguous means Jira may have done the work anyway (timeout, 5xx, lost response). */
export class JiraError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly ambiguous: boolean,
  ) {
    super(message);
    this.name = 'JiraError';
  }
}

export function isAmbiguousStatus(status: number | null): boolean {
  return status === null || status === 408 || status >= 500;
}

export interface AttachmentInfo {
  id: string;
  issueId: string;
  issueKey: string;
  filename: string;
  bytes: number;
  /** ISO time. */
  created: string;
}

export interface IssueText extends IssueRef {
  projectId: string;
  summary: string;
  /** The description as plain text. */
  text: string;
}

/** A fix version that is not out yet. */
export interface JiraRelease {
  id: string;
  name: string;
  /** The planned day, or null when Jira has none. */
  date: string | null;
}

/** A work item with its text, and the releases it is planned for. */
export interface PlannedIssue extends IssueText {
  /** Whether Warrant wrote it, as the work item of an update, a re-test task or an approval. */
  written: boolean;
  releases: JiraRelease[];
}

export interface JiraPort {
  /** Spaces where the signed-in user can create work items. */
  listSpaces(): Promise<ProjectInfo[]>;
  getProject(projectIdOrKey: string): Promise<ProjectInfo>;
  listIssueTypes(projectId: string): Promise<IssueTypeInfo[]>;
  listCreateFields(projectId: string, issueTypeId: string): Promise<CreateField[]>;
  createIssue(body: CreateIssueBody): Promise<IssueRef>;
  /** Issues whose creation marker names this operation, in any space: a retry may come from another one. */
  findByOperation(operationId: string): Promise<IssueRef[]>;
  /** Adds a comment, one paragraph per line. As the app only where no user is there to act. */
  addComment(issueId: string, text: string | string[], as?: 'user' | 'app'): Promise<void>;
  /** Files on these issues, for the issues the signed-in user can open. */
  listAttachments(issueIds: string[]): Promise<AttachmentInfo[]>;
  readAttachment(attachmentId: string): Promise<string>;
  /** Adds a file to an issue. */
  attach(issueId: string, file: { name: string; text: string | Uint8Array }): Promise<void>;
  /** The issues among these ids that the signed-in user can open. Others are left out. */
  readIssues(ids: string[]): Promise<Map<string, IssueView>>;
  /** Which of these issues still exist, whoever may see them. Reveals nothing else about them. */
  existing(ids: string[]): Promise<Set<string>>;
  /** Title and description of one issue, by id or key. Null when the signed-in user cannot open it. */
  readText(issueIdOrKey: string): Promise<IssueText | null>;
  /** Fix versions that are not out yet, for each of these issues. Asked as the app, for the daily check. */
  releasesOf(issueIds: string[]): Promise<Map<string, JiraRelease[]>>;
  /** What people wrote below these issues, oldest first, without Warrant's own comments. */
  commentsOf(issueIds: string[]): Promise<Map<string, string[]>>;
  /** Work items in these spaces that are planned for a fix version not out yet, as far as the signed-in user can open them. */
  planned(projectIds: string[]): Promise<{ issues: PlannedIssue[]; more: boolean }>;
  /** Work items in these spaces that are not done and contain one of these names anywhere in their text. */
  naming(projectIds: string[], names: string[]): Promise<{ issues: PlannedIssue[]; more: boolean }>;
  /** One property of an issue, or null when it has none. */
  readProperty(issueId: string, key: string): Promise<unknown>;
  /** Writes one property of an existing issue. */
  setProperty(issueId: string, key: string, value: unknown): Promise<void>;
  /** Whether the signed-in user may edit the issue. */
  canEdit(issueId: string): Promise<boolean>;
}

/** Issue property that marks an issue with the operation that created it. Indexed in the manifest. */
export const OPERATION_PROPERTY = 'warrant-op';
