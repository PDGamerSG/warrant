// In-memory Store with the same uniqueness rules as the SQL tables.

import type { Build, Resolution, TestRun } from '../../src/engine/types';
import type { AssessmentRecord } from '../../src/records/types';
import type {
  AuditEntry,
  OperationRecord,
  OperationState,
  Store,
  StoredRevision,
  StoredUpdate,
  TaskRecord,
} from '../../src/store/types';

export class MemoryStore implements Store {
  counters = new Map<string, number>();
  operations = new Map<string, OperationRecord>();
  updates = new Map<string, Omit<StoredUpdate, 'currentRevision'>>();
  revisions = new Map<string, StoredRevision>();
  tasks = new Map<string, TaskRecord>();
  auditLog: AuditEntry[] = [];
  runs = new Map<string, TestRun>();
  resolutions = new Map<string, Resolution>();
  records = new Map<string, AssessmentRecord>();

  constructor(private readonly lineage = 'aeb-main', private readonly rxswin = 'R152-SAMPLE-0001') {}

  async nextSeq(name: string): Promise<number> {
    const next = (this.counters.get(name) ?? 0) + 1;
    this.counters.set(name, next);
    return next;
  }

  async claimOperation(subject: string, id: string, nowMs: number) {
    const existing = [...this.operations.values()].find((o) => o.subject === subject);
    if (existing) return { record: { ...existing }, fresh: false };
    const record: OperationRecord = { id, subject, state: 'pending', issueId: null, issueKey: null, updatedMs: nowMs };
    this.operations.set(id, record);
    return { record: { ...record }, fresh: true };
  }

  async updateOperation(id: string, patch: { state: OperationState; issueId?: string; issueKey?: string }, nowMs: number) {
    const record = this.operations.get(id);
    if (!record) throw new Error(`No operation ${id}`);
    this.operations.set(id, {
      ...record,
      state: patch.state,
      issueId: patch.issueId ?? record.issueId,
      issueKey: patch.issueKey ?? record.issueKey,
      updatedMs: nowMs,
    });
  }

  private current(updateId: string): number {
    return Math.max(0, ...[...this.revisions.values()].filter((r) => r.updateId === updateId).map((r) => r.revision));
  }

  async getUpdate(id: string): Promise<StoredUpdate | null> {
    const u = this.updates.get(id);
    return u ? { ...u, currentRevision: this.current(id) } : null;
  }

  async listUpdates(): Promise<StoredUpdate[]> {
    return [...this.updates.values()]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((u) => ({ ...u, currentRevision: this.current(u.id) }));
  }

  async insertUpdate(update: StoredUpdate): Promise<void> {
    if (this.updates.has(update.id)) return;
    const { currentRevision: _ignored, ...row } = update;
    this.updates.set(update.id, row);
  }

  async getRevision(updateId: string, revision: number): Promise<StoredRevision | null> {
    return this.revisions.get(`${updateId}#${revision}`) ?? null;
  }

  async insertRevision(revision: StoredRevision): Promise<boolean> {
    const key = `${revision.updateId}#${revision.revision}`;
    if (this.revisions.has(key)) return false;
    this.revisions.set(key, structuredClone(revision));
    return true;
  }

  async listTasks(updateId: string): Promise<TaskRecord[]> {
    return [...this.tasks.values()].filter((t) => t.updateId === updateId).map((t) => structuredClone(t));
  }

  async saveTask(task: TaskRecord): Promise<void> {
    this.tasks.set(`${task.updateId}#${task.caseId}`, structuredClone(task));
  }

  async listBuilds(): Promise<Build[]> {
    const byId = new Map<string, Build>();
    for (const r of this.revisions.values()) {
      byId.set(r.buildId, {
        id: r.buildId,
        seq: r.buildSeq,
        lineage: this.lineage,
        rxswin: this.rxswin,
        parameters: { ...r.parameters },
        components: { ...r.components },
      });
    }
    return [...byId.values()];
  }

  async listRuns(): Promise<TestRun[]> {
    return [...this.runs.values()].map((r) => structuredClone(r));
  }

  async insertRun(run: TestRun): Promise<boolean> {
    if (this.runs.has(run.id)) return false;
    this.runs.set(run.id, structuredClone(run));
    return true;
  }

  async listResolutions(): Promise<Resolution[]> {
    return [...this.resolutions.values()].map((r) => structuredClone(r));
  }

  async insertResolution(resolution: Resolution): Promise<boolean> {
    if (this.resolutions.has(resolution.id)) return false;
    this.resolutions.set(resolution.id, structuredClone(resolution));
    return true;
  }

  async listRecords(updateId: string): Promise<AssessmentRecord[]> {
    return [...this.records.values()].filter((r) => r.updateId === updateId).map((r) => structuredClone(r));
  }

  async insertRecord(record: AssessmentRecord): Promise<boolean> {
    if (this.records.has(record.id)) return false;
    if (this.current(record.updateId) !== record.vector.revision) return false;
    if (this.runs.size + this.resolutions.size !== record.vector.evidence) return false;
    this.records.set(record.id, structuredClone(record));
    return true;
  }

  async clear(): Promise<void> {
    for (const m of [this.operations, this.updates, this.revisions, this.tasks, this.runs, this.resolutions, this.records]) m.clear();
  }

  async audit(entry: AuditEntry): Promise<void> {
    this.auditLog.push(entry);
  }
}
