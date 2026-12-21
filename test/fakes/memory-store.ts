// In-memory Store with the same uniqueness rules as the SQL tables.

import type { Withdrawal } from '../../src/approvals/catalog';
import { operationPatterns } from '../../src/approvals/subjects';
import type { Pace } from '../../src/engine/track';
import type { Build, Resolution, TestRun } from '../../src/engine/types';
import type { AssessmentRecord, AuthorityStatus, Signature } from '../../src/records/types';
import type {
  AssumptionEntry,
  AuditEntry,
  HistoryEntry,
  OperationRecord,
  OperationState,
  RevisionBase,
  Store,
  StoredAccount,
  StoredApproval,
  StoredRevision,
  StoredUpdate,
  TaskRecord,
  WatchState,
} from '../../src/store/types';

/** A value with the approval it belongs to. */
type Owned<T> = { approvalId: string; value: T };

export class MemoryStore implements Store {
  counters = new Map<string, number>();
  operations = new Map<string, OperationRecord>();
  approvals = new Map<string, StoredApproval>();
  updates = new Map<string, Omit<StoredUpdate, 'currentRevision'>>();
  revisions = new Map<string, StoredRevision & { base: RevisionBase }>();
  tasks = new Map<string, TaskRecord>();
  auditLog: HistoryEntry[] = [];
  runs = new Map<string, Owned<TestRun>>();
  resolutions = new Map<string, Owned<Resolution>>();
  assumptions = new Map<string, Owned<AssumptionEntry>>();
  withdrawals = new Map<string, Owned<Withdrawal>>();
  records = new Map<string, AssessmentRecord>();
  signatures = new Map<string, Signature>();
  watches = new Map<string, WatchState>();
  paces = new Map<string, Pace>();
  reported = new Map<string, number>();

  private of<T>(map: Map<string, Owned<T>>, approvalId: string): T[] {
    return [...map.values()].filter((x) => x.approvalId === approvalId).map((x) => structuredClone(x.value));
  }

  private add<T>(map: Map<string, Owned<T>>, key: string, approvalId: string, value: T): boolean {
    if (map.has(key)) return false;
    map.set(key, { approvalId, value: structuredClone(value) });
    return true;
  }

  async nextSeq(name: string, count = 1): Promise<number> {
    const next = (this.counters.get(name) ?? 0) + count;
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

  async getOperation(subject: string): Promise<OperationRecord | null> {
    const found = [...this.operations.values()].find((o) => o.subject === subject);
    return found ? { ...found } : null;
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

  async insertApproval(approval: StoredApproval): Promise<boolean> {
    if (this.approvals.has(approval.id)) return false;
    this.approvals.set(approval.id, structuredClone(approval));
    return true;
  }

  async getApproval(id: string): Promise<StoredApproval | null> {
    return this.approvals.get(id) ?? null;
  }

  async listApprovals() {
    return [...this.approvals.values()].map(({ catalog: _catalog, ...rest }) => rest);
  }

  async getPace(approvalId: string): Promise<Pace | null> {
    return this.paces.get(approvalId) ?? null;
  }

  async savePace(approvalId: string, pace: Pace): Promise<void> {
    this.paces.set(approvalId, { ...pace });
  }

  private current(updateId: string): number {
    return Math.max(0, ...[...this.revisions.values()].filter((r) => r.updateId === updateId).map((r) => r.revision));
  }

  async getUpdate(id: string): Promise<StoredUpdate | null> {
    const u = this.updates.get(id);
    return u ? { ...u, currentRevision: this.current(id) } : null;
  }

  async getUpdateByIssue(issueId: string): Promise<StoredUpdate | null> {
    const found = [...this.updates.values()].find((u) => u.issueId === issueId);
    return found ? this.getUpdate(found.id) : null;
  }

  async listUpdates(): Promise<StoredUpdate[]> {
    return [...this.updates.values()]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((u) => ({ ...u, currentRevision: this.current(u.id) }));
  }

  async insertUpdate(update: Omit<StoredUpdate, 'createdMs'>, nowMs: number): Promise<void> {
    if (this.updates.has(update.id)) return;
    const { currentRevision: _ignored, ...row } = update;
    this.updates.set(update.id, { ...row, createdMs: nowMs });
  }

  async getRevision(updateId: string, revision: number): Promise<StoredRevision | null> {
    const found = this.revisions.get(`${updateId}#${revision}`);
    if (!found) return null;
    const { base: _base, ...rest } = found;
    return rest;
  }

  async insertRevision(revision: StoredRevision, base: RevisionBase): Promise<boolean> {
    const key = `${revision.updateId}#${revision.revision}`;
    if (this.revisions.has(key)) return false;
    this.revisions.set(key, { ...structuredClone(revision), base });
    return true;
  }

  async listCurrentRevisions(updateIds: string[]): Promise<StoredRevision[]> {
    const found = await Promise.all(updateIds.map((id) => this.getRevision(id, this.current(id))));
    return found.filter((r): r is StoredRevision => r !== null);
  }

  async listTasks(updateId: string): Promise<TaskRecord[]> {
    return [...this.tasks.values()].filter((t) => t.updateId === updateId).map((t) => structuredClone(t));
  }

  async getTaskByIssue(issueIdOrKey: string): Promise<TaskRecord | null> {
    const found = [...this.tasks.values()].find((t) => t.issueId === issueIdOrKey || t.issueKey === issueIdOrKey);
    return found ? structuredClone(found) : null;
  }

  async saveTask(task: TaskRecord): Promise<void> {
    this.tasks.set(`${task.updateId}#${task.caseId}`, structuredClone(task));
  }

  async listBuilds(approvalId: string): Promise<Build[]> {
    const byId = new Map<string, Build>();
    for (const { base, ...r } of this.revisions.values()) {
      if (base.approvalId !== approvalId) continue;
      byId.set(r.buildId, {
        id: r.buildId,
        seq: r.buildSeq,
        lineage: base.lineage,
        rxswin: base.rxswin,
        parameters: { ...r.parameters },
        components: { ...r.components },
      });
    }
    return [...byId.values()];
  }

  async listRuns(approvalId: string) {
    return this.of(this.runs, approvalId);
  }

  async insertRun(approvalId: string, run: TestRun) {
    return this.add(this.runs, run.id, approvalId, run);
  }

  async listResolutions(approvalId: string) {
    return this.of(this.resolutions, approvalId);
  }

  async insertResolution(approvalId: string, resolution: Resolution) {
    return this.add(this.resolutions, resolution.id, approvalId, resolution);
  }

  async listAssumptions(approvalId: string) {
    return this.of(this.assumptions, approvalId);
  }

  async insertAssumption(approvalId: string, assumption: AssumptionEntry) {
    return this.add(this.assumptions, assumption.id, approvalId, assumption);
  }

  async listWithdrawals(approvalId: string) {
    return this.of(this.withdrawals, approvalId);
  }

  async insertWithdrawal(approvalId: string, withdrawal: Withdrawal) {
    return this.add(this.withdrawals, withdrawal.assumptionId, approvalId, withdrawal);
  }

  async listLatestRecords(approvalId: string, status?: AuthorityStatus): Promise<AssessmentRecord[]> {
    const ids = [...this.updates.values()].filter((u) => u.approvalId === approvalId).map((u) => u.id).sort();
    const latest = (await Promise.all(ids.map((id) => this.listRecords(id)))).flatMap((r) => r.slice(-1));
    return latest.filter((r) => status === undefined || r.answers.authorityStatus === status);
  }

  async listLatestRecordsOf(updateIds: string[]): Promise<AssessmentRecord[]> {
    return (await Promise.all([...updateIds].sort().map((id) => this.listRecords(id)))).flatMap((r) => r.slice(-1));
  }

  async listRecords(updateId: string): Promise<AssessmentRecord[]> {
    const number = (id: string) => Number(id.slice(id.lastIndexOf('A') + 1));
    return [...this.records.values()]
      .filter((r) => r.updateId === updateId)
      .sort((a, b) => number(a.id) - number(b.id))
      .map((r) => structuredClone(r));
  }

  async insertRecord(record: AssessmentRecord, approvalId: string, assumptionChanges: number): Promise<boolean> {
    if (this.records.has(record.id)) return false;
    if (this.current(record.updateId) !== record.vector.revision) return false;
    const count = (...maps: Array<Map<string, Owned<unknown>>>) => maps.reduce((n, m) => n + this.of(m, approvalId).length, 0);
    if (count(this.runs, this.resolutions) !== record.vector.evidence) return false;
    if (count(this.assumptions, this.withdrawals) !== assumptionChanges) return false;
    this.records.set(record.id, structuredClone(record));
    return true;
  }

  async listSignatures(updateId: string): Promise<Signature[]> {
    return [...this.signatures.values()].filter((s) => s.updateId === updateId).map((s) => ({ ...s }));
  }

  async insertSignature(signature: Signature): Promise<boolean> {
    if (this.signatures.has(signature.recordId)) return false;
    this.signatures.set(signature.recordId, { ...signature });
    return true;
  }

  async clear(approvalId: string): Promise<void> {
    const updates = new Set([...this.updates.values()].filter((u) => u.approvalId === approvalId).map((u) => u.id));
    for (const m of [this.runs, this.resolutions, this.assumptions, this.withdrawals] as Array<Map<string, Owned<unknown>>>) {
      for (const [k, v] of m) if (v.approvalId === approvalId) m.delete(k);
    }
    for (const m of [this.revisions, this.tasks, this.records, this.signatures, this.watches] as Array<Map<string, { updateId: string }>>) {
      for (const [k, v] of m) if (updates.has(v.updateId)) m.delete(k);
    }
    const patterns = operationPatterns(approvalId).map((p) => p.replace(/%$/, ''));
    for (const [k, o] of this.operations) if (patterns.some((p) => o.subject.startsWith(p))) this.operations.delete(k);
    for (const id of updates) this.updates.delete(id);
    this.approvals.delete(approvalId);
    this.paces.delete(approvalId);
  }

  async listAccounts(): Promise<StoredAccount[]> {
    const kept: Array<[string, number]> = [
      ...[...this.revisions.values()].map((r): [string, number] => [r.createdBy, r.createdMs]),
      ...[...this.approvals.values()].map((a): [string, number] => [a.createdBy, a.createdMs]),
      ...[...this.assumptions.values()].map((a): [string, number] => [a.value.reviewer, Infinity]),
      ...[...this.withdrawals.values()].map((w): [string, number] => [w.value.reviewer, Date.parse(w.value.date)]),
      ...[...this.resolutions.values()].map((r): [string, number] => [r.value.reviewer, Date.parse(r.value.resolvedAt)]),
      ...[...this.records.values()].map((r): [string, number] => [r.reviewer, Date.parse(r.savedAt)]),
      ...[...this.signatures.values()].map((s): [string, number] => [s.reviewer, Date.parse(s.signedAt)]),
      ...this.auditLog.map((e): [string, number] => [e.actor, e.atMs]),
    ];
    return [...new Set(kept.map(([id]) => id))].sort().map((accountId) => ({
      accountId,
      sinceMs: Math.min(...kept.filter(([id]) => id === accountId).map(([, at]) => at)),
      reportedMs: this.reported.get(accountId) ?? null,
    }));
  }

  async markReported(accountIds: string[], nowMs: number): Promise<void> {
    for (const id of accountIds) this.reported.set(id, nowMs);
  }

  async replaceAccount(accountId: string, by: string): Promise<void> {
    for (const r of [...this.revisions.values(), ...this.approvals.values()]) if (r.createdBy === accountId) r.createdBy = by;
    for (const m of [this.assumptions, this.withdrawals, this.resolutions] as Array<Map<string, Owned<{ reviewer: string }>>>) {
      for (const { value } of m.values()) if (value.reviewer === accountId) value.reviewer = by;
    }
    for (const s of this.signatures.values()) if (s.reviewer === accountId) s.reviewer = by;
    for (const e of this.auditLog) if (e.actor === accountId) e.actor = by;
    this.reported.delete(accountId);
  }

  async replaceRecord(record: AssessmentRecord): Promise<void> {
    const { snapshot, reviewer, digest, resealed } = structuredClone(record);
    Object.assign(this.records.get(record.id)!, { snapshot, reviewer, digest, resealed });
  }

  async audit(entry: AuditEntry, nowMs: number): Promise<void> {
    this.auditLog.push({ ...entry, atMs: nowMs });
  }

  async listHistory(updateId: string, approvalId: string, sinceMs: number, limit: number): Promise<HistoryEntry[]> {
    return this.auditLog
      .filter((e) => (e.updateId === updateId || e.updateId === approvalId || e.subject === updateId || e.subject.startsWith(`${updateId}-`)) && e.atMs >= sinceMs)
      .reverse()
      .slice(0, limit);
  }

  async getWatch(updateId: string): Promise<WatchState | null> {
    return this.watches.get(updateId) ?? null;
  }

  async saveWatch(watch: WatchState): Promise<void> {
    this.watches.set(watch.updateId, structuredClone(watch));
  }
}
