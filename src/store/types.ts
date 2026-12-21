// What the update, revision and task logic needs from storage. The Forge SQL
// implementation is src/db/sql-store.ts; tests use an in-memory one.

import type { Catalog, Withdrawal } from '../approvals/catalog';
import type { Pace } from '../engine/track';
import type { Assumption, Build, ParamValue, Resolution, TestRun, VersionStatement } from '../engine/types';
import type { AssessmentRecord, AuthorityStatus, Signature } from '../records/types';

/** Exactly-once record for an issue Warrant creates in Jira. */
export type OperationState = 'pending' | 'created' | 'pending-resolution' | 'failed';

export interface OperationRecord {
  id: string;
  /** What the issue is for, unique: `update:U-102` or `task:U-102:stat-ro-60`. */
  subject: string;
  state: OperationState;
  issueId: string | null;
  issueKey: string | null;
  updatedMs: number;
}

/** An approval someone set up in Warrant. Its catalog never changes after that. */
export interface StoredApproval {
  id: string;
  name: string;
  /** The Jira issue whose permissions decide who sees and edits the approval. */
  issueId: string;
  issueKey: string;
  catalog: Catalog;
  createdBy: string;
  createdMs: number;
}

export interface StoredUpdate {
  id: string;
  approvalId: string;
  /** What the update is for, in a few words. */
  summary: string;
  issueId: string;
  issueKey: string;
  /** Highest saved revision. */
  currentRevision: number;
  createdMs: number;
}

export interface StoredRevision {
  updateId: string;
  revision: number;
  /** The approved software it starts from. */
  fromBuildId: string;
  buildId: string;
  buildSeq: number;
  parameters: Record<string, ParamValue>;
  components: Record<string, string>;
  createdBy: string;
  createdMs: number;
}

export type TaskState = 'open' | 'no-longer-needed';

/** What a re-test task asks for. A later revision updates it instead of creating a new task. */
export interface TaskTarget {
  revision: number;
  buildId: string;
  vehicleVariant: string;
  testPlanRevision: string;
  reason: string;
}

/** One re-test task per (update, case). Its id is the id of the operation that created the issue. */
export interface TaskRecord {
  id: string;
  updateId: string;
  caseId: string;
  state: TaskState;
  issueId: string;
  issueKey: string;
  target: TaskTarget;
}

export interface AuditEntry {
  actor: string;
  action: string;
  subject: string;
  /** The update it belongs to, or the approval for what touches all of its updates. Histories are read by this. */
  updateId?: string;
  detail?: Record<string, unknown>;
}

export interface HistoryEntry extends AuditEntry {
  atMs: number;
}

/** What the daily check saw last for an update. */
export interface WatchState {
  updateId: string;
  /** The inputs people control. While it stays the same, a changed answer changed by itself. */
  vector: string;
  /** Case id to state. */
  states: Record<string, string>;
}

/** What a revision's build takes from the approved software it starts from. */
export interface RevisionBase {
  approvalId: string;
  lineage: string;
  rxswin: string;
}

/** What one person vouches for. Both kinds are withdrawn the same way. */
export type AssumptionEntry = Assumption | VersionStatement;

export interface StoredAccount {
  accountId: string;
  sinceMs: number;
  reportedMs: number | null;
}

export interface Store {
  /** Takes the next `count` values of a named counter and returns the last; unique even under concurrent callers. */
  nextSeq(name: string, count?: number): Promise<number>;

  /** Inserts a pending operation for the subject, or returns the one that already exists. */
  claimOperation(subject: string, id: string, nowMs: number): Promise<{ record: OperationRecord; fresh: boolean }>;
  /** The record for a subject, or null while there is none. */
  getOperation(subject: string): Promise<OperationRecord | null>;
  updateOperation(
    id: string,
    patch: { state: OperationState; issueId?: string; issueKey?: string },
    nowMs: number,
  ): Promise<void>;

  /** Returns false when an approval with that id exists. */
  insertApproval(approval: StoredApproval): Promise<boolean>;
  getApproval(id: string): Promise<StoredApproval | null>;
  listApprovals(): Promise<Array<Omit<StoredApproval, 'catalog'>>>;

  /** The pace someone set for an approval, or null. */
  getPace(approvalId: string): Promise<Pace | null>;
  savePace(approvalId: string, pace: Pace, nowMs: number): Promise<void>;

  getUpdate(id: string): Promise<StoredUpdate | null>;
  /** The update behind a Jira issue. */
  getUpdateByIssue(issueId: string): Promise<StoredUpdate | null>;
  /** Updates of every approval, by id. */
  listUpdates(): Promise<StoredUpdate[]>;
  /** Does nothing if the update already exists. */
  insertUpdate(update: Omit<StoredUpdate, 'createdMs'>, nowMs: number): Promise<void>;

  getRevision(updateId: string, revision: number): Promise<StoredRevision | null>;
  /** The highest revision of each of these updates, in no particular order. */
  listCurrentRevisions(updateIds: string[]): Promise<StoredRevision[]>;
  /**
   * Saves a revision. Returns false when that revision number already exists: the
   * unique (update, revision) key is the compare-and-set that keeps two saves from
   * both becoming revision n + 1.
   */
  insertRevision(revision: StoredRevision, base: RevisionBase): Promise<boolean>;

  listTasks(updateId: string): Promise<TaskRecord[]>;
  /** The re-test task behind a Jira issue, by the issue's id or key. */
  getTaskByIssue(issueIdOrKey: string): Promise<TaskRecord | null>;
  /** Inserts or replaces the task for (updateId, caseId). */
  saveTask(task: TaskRecord, nowMs: number): Promise<void>;

  /** Builds of every saved revision of an approval's updates, for runs that name them. */
  listBuilds(approvalId: string): Promise<Build[]>;

  /** Imported runs, oldest first. */
  listRuns(approvalId: string): Promise<TestRun[]>;
  /** Stores an imported run. Returns false when a run with that id already exists. */
  insertRun(approvalId: string, run: TestRun, evidenceSeq: number, nowMs: number): Promise<boolean>;

  listResolutions(approvalId: string): Promise<Resolution[]>;
  /** Stores a resolution. Returns false when one with that id already exists; resolutions never change. */
  insertResolution(approvalId: string, resolution: Resolution, evidenceSeq: number): Promise<boolean>;

  /** Assumptions and statements about versions that people added, oldest first. */
  listAssumptions(approvalId: string): Promise<AssumptionEntry[]>;
  insertAssumption(approvalId: string, entry: AssumptionEntry, nowMs: number): Promise<boolean>;
  listWithdrawals(approvalId: string): Promise<Withdrawal[]>;
  /** Ends an assumption, bundled or added. Returns false when it has ended already. */
  insertWithdrawal(approvalId: string, withdrawal: Withdrawal): Promise<boolean>;

  /** Saved assessments of an update, oldest first. */
  listRecords(updateId: string): Promise<AssessmentRecord[]>;
  /** The newest assessment of each update of an approval, or only those of them with this authority status. */
  listLatestRecords(approvalId: string, status?: AuthorityStatus): Promise<AssessmentRecord[]>;
  /** The newest assessment of each of these updates that has one. */
  listLatestRecordsOf(updateIds: string[]): Promise<AssessmentRecord[]>;
  /**
   * Stores an assessment in one statement that also checks its inputs: returns false
   * when the update revision, the evidence or the assumptions are no longer the ones
   * assessed, or when the record id is taken.
   */
  insertRecord(record: AssessmentRecord, approvalId: string, assumptionChanges: number): Promise<boolean>;

  /** What second persons said about the assessments of an update. */
  listSignatures(updateId: string): Promise<Signature[]>;
  /** Returns false when the assessment has a signature already. */
  insertSignature(signature: Signature): Promise<boolean>;

  /**
   * Removes an approval's updates, revisions, tasks, runs, resolutions, assumptions,
   * assessments and pace, and the approval itself. Counters and the audit log stay.
   */
  clear(approvalId: string): Promise<void>;

  /** Every account id kept, with when it was first stored and when it was last reported to Atlassian. */
  listAccounts(): Promise<StoredAccount[]>;
  markReported(accountIds: string[], nowMs: number): Promise<void>;
  /** Replaces an account id everywhere except in saved assessments. */
  replaceAccount(accountId: string, by: string): Promise<void>;
  /** Puts back an assessment from which an account id was erased. Only the snapshot, the reviewer and the digest can differ. */
  replaceRecord(record: AssessmentRecord): Promise<void>;

  audit(entry: AuditEntry, nowMs: number): Promise<void>;
  /** What happened to an update, and to its approval as a whole, since the given time. Newest first. */
  listHistory(updateId: string, approvalId: string, sinceMs: number, limit: number): Promise<HistoryEntry[]>;

  getWatch(updateId: string): Promise<WatchState | null>;
  saveWatch(watch: WatchState, nowMs: number): Promise<void>;
}
