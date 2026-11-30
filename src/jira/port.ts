// The Jira calls Warrant makes. src/jira/forge-jira.ts implements them with
// @forge/api as the signed-in user; tests use a fake.

export interface IssueRef {
  id: string;
  key: string;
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

export interface JiraPort {
  getProject(projectIdOrKey: string): Promise<ProjectInfo>;
  listIssueTypes(projectId: string): Promise<IssueTypeInfo[]>;
  listCreateFields(projectId: string, issueTypeId: string): Promise<CreateField[]>;
  createIssue(body: CreateIssueBody): Promise<IssueRef>;
  /** Issues in the project whose creation marker names this operation. */
  findByOperation(projectId: string, operationId: string): Promise<IssueRef[]>;
  addComment(issueId: string, text: string): Promise<void>;
}

/** Issue property that marks an issue with the operation that created it. Indexed in the manifest. */
export const OPERATION_PROPERTY = 'warrant-op';
