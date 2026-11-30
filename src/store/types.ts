// What the update, revision and task logic needs from storage. The Forge SQL
// implementation is src/db/sql-store.ts; tests use an in-memory one.

import type { ParamValue } from '../engine/types';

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

export interface StoredUpdate {
  id: string;
  issueId: string;
  issueKey: string;
  /** Highest saved revision. */
  currentRevision: number;
}

export interface StoredRevision {
  updateId: string;
  revision: number;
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
  detail?: Record<string, unknown>;
}

export interface Store {
  /** Next value of a named counter; unique even under concurrent callers. */
  nextSeq(name: string): Promise<number>;

  /** Inserts a pending operation for the subject, or returns the one that already exists. */
  claimOperation(subject: string, id: string, nowMs: number): Promise<{ record: OperationRecord; fresh: boolean }>;
  updateOperation(
    id: string,
    patch: { state: OperationState; issueId?: string; issueKey?: string },
    nowMs: number,
  ): Promise<void>;

  getUpdate(id: string): Promise<StoredUpdate | null>;
  listUpdates(): Promise<StoredUpdate[]>;
  /** Does nothing if the update already exists. */
  insertUpdate(update: StoredUpdate, nowMs: number): Promise<void>;

  getRevision(updateId: string, revision: number): Promise<StoredRevision | null>;
  /**
   * Saves a revision. Returns false when that revision number already exists: the
   * unique (update, revision) key is the compare-and-set that keeps two saves from
   * both becoming revision n + 1.
   */
  insertRevision(revision: StoredRevision): Promise<boolean>;

  listTasks(updateId: string): Promise<TaskRecord[]>;
  /** Inserts or replaces the task for (updateId, caseId). */
  saveTask(task: TaskRecord, nowMs: number): Promise<void>;

  audit(entry: AuditEntry, nowMs: number): Promise<void>;
}
