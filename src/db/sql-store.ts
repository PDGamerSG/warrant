// Store on Forge SQL. Uniqueness comes from the table keys: INSERT IGNORE on a
// unique key is the compare-and-set for operations and revisions.

import { sql, type UpdateQueryResponse } from '@forge/sql';
import type { Catalog, Withdrawal } from '../approvals/catalog';
import { operationPatterns } from '../approvals/subjects';
import { pacer } from './pace';
import type { Pace } from '../engine/track';
import type { Build, CheckResult, MeasuredSetup, ParamValue, Resolution, TestRun } from '../engine/types';
import type { AssessmentAnswers, AssessmentRecord, AuthorityStatus, EvidenceSnapshot, InputVector, Signature } from '../records/types';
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
  TaskState,
  TaskTarget,
  WatchState,
} from '../store/types';

type Row = Record<string, unknown>;

/** Together at most 140 queries in any second, under the 150 of Forge SQL. */
const pace = pacer(80, 60);

async function rows(query: string, ...params: unknown[]): Promise<Row[]> {
  await pace();
  const result = await sql.prepare<Row>(query).bindParams(...params).execute();
  return result.rows as Row[];
}

async function affected(query: string, ...params: unknown[]): Promise<number> {
  await pace();
  const result = await sql.prepare<UpdateQueryResponse>(query).bindParams(...params).execute();
  return result.rows.affectedRows;
}

const json = <T>(value: unknown): T => (typeof value === 'string' ? JSON.parse(value) : value) as T;
const str = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
const nullableStr = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const dateTime = (ms: number): string => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const dateOnly = (value: unknown): string =>
  value instanceof Date ? value.toISOString().slice(0, 10) : str(value).slice(0, 10);
const parseDateTime = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  const s = str(value);
  return Date.parse(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
};

type ScopeAnswers = Pick<
  AssessmentAnswers,
  'otherSystems' | 'changesFunctions' | 'changesApprovalParameter' | 'changesInformationPackage' | 'rxswinAfter'
>;

/** The n in `U-102-A<n>`. */
const recordNumber = (id: string): number => Number(id.slice(id.lastIndexOf('A') + 1));

/** Whole assessments read by one query. Forge SQL answers with at most 4 MiB, and one can take 50 KB. */
const RECORDS_AT_ONCE = 20;
/** Runs read by one query. One takes about 1.3 KB, more with many software values. */
const RUNS_AT_ONCE = 500;
/** Updates named in one query. */
const UPDATES_AT_ONCE = 200;

const REVISION_COLUMNS = 'r.update_id, r.revision, r.from_build_id, r.to_build_id, r.created_by, r.created_at, b.seq, b.parameters, b.components';
const places = (values: readonly unknown[]) => values.map(() => '?').join(', ');

function inGroups<T>(values: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, i) => values.slice(i * size, (i + 1) * size));
}

export class SqlStore implements Store {
  async nextSeq(name: string, count = 1): Promise<number> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const [row] = await rows('SELECT value FROM sequence_counter WHERE name = ?', name);
      if (!row) {
        if ((await affected('INSERT IGNORE INTO sequence_counter (name, value) VALUES (?, ?)', name, count)) === 1) return count;
        continue;
      }
      const current = Number(row.value);
      const won = await affected(
        'UPDATE sequence_counter SET value = ? WHERE name = ? AND value = ?',
        current + count,
        name,
        current,
      );
      if (won === 1) return current + count;
    }
    throw new Error(`Could not take the next ${name} number; try again.`);
  }

  private toOperation(row: Row): OperationRecord {
    return {
      id: str(row.id),
      subject: str(row.subject),
      state: str(row.state) as OperationState,
      issueId: nullableStr(row.issue_id),
      issueKey: nullableStr(row.issue_key),
      updatedMs: Number(row.updated_ms),
    };
  }

  async claimOperation(subject: string, id: string, nowMs: number) {
    const inserted = await affected(
      `INSERT IGNORE INTO issue_operation (id, subject, state, issue_id, issue_key, updated_ms, created_at)
       VALUES (?, ?, 'pending', NULL, NULL, ?, ?)`,
      id,
      subject,
      nowMs,
      dateTime(nowMs),
    );
    const [row] = await rows('SELECT * FROM issue_operation WHERE subject = ?', subject);
    if (!row) throw new Error(`Operation for ${subject} could not be recorded.`);
    return { record: this.toOperation(row), fresh: inserted === 1 };
  }

  async getOperation(subject: string): Promise<OperationRecord | null> {
    const [row] = await rows('SELECT * FROM issue_operation WHERE subject = ?', subject);
    return row ? this.toOperation(row) : null;
  }

  async updateOperation(id: string, patch: { state: OperationState; issueId?: string; issueKey?: string }, nowMs: number) {
    await affected(
      `UPDATE issue_operation SET state = ?, issue_id = COALESCE(?, issue_id), issue_key = COALESCE(?, issue_key),
       updated_ms = ? WHERE id = ?`,
      patch.state,
      patch.issueId ?? null,
      patch.issueKey ?? null,
      nowMs,
      id,
    );
  }

  private toUpdate(row: Row): StoredUpdate {
    return {
      id: str(row.id),
      approvalId: str(row.approval_id),
      summary: str(row.summary),
      issueId: str(row.issue_id),
      issueKey: str(row.issue_key),
      currentRevision: Number(row.current_revision ?? 0),
      createdMs: parseDateTime(row.created_at),
    };
  }

  private toApproval(row: Row): Omit<StoredApproval, 'catalog'> {
    return {
      id: str(row.id),
      name: str(row.name),
      issueId: str(row.issue_id),
      issueKey: str(row.issue_key),
      createdBy: str(row.created_by),
      createdMs: parseDateTime(row.created_at),
    };
  }

  async insertApproval(a: StoredApproval): Promise<boolean> {
    const inserted = await affected(
      `INSERT IGNORE INTO approval_document (id, name, issue_id, issue_key, document, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      a.id,
      a.name,
      a.issueId,
      a.issueKey,
      JSON.stringify(a.catalog),
      a.createdBy,
      dateTime(a.createdMs),
    );
    return inserted === 1;
  }

  async getApproval(id: string): Promise<StoredApproval | null> {
    const [row] = await rows('SELECT * FROM approval_document WHERE id = ?', id);
    return row ? { ...this.toApproval(row), catalog: json<Catalog>(row.document) } : null;
  }

  async listApprovals(): Promise<Array<Omit<StoredApproval, 'catalog'>>> {
    const found = await rows('SELECT id, name, issue_id, issue_key, created_by, created_at FROM approval_document ORDER BY created_at, id');
    return found.map((r) => this.toApproval(r));
  }

  private static readonly UPDATE_SELECT = `SELECT u.id, u.approval_id, u.summary, u.issue_id, u.issue_key, u.created_at,
      COALESCE((SELECT MAX(r.revision) FROM update_revision r WHERE r.update_id = u.id), 0) AS current_revision
    FROM software_update u`;

  async getPace(approvalId: string): Promise<Pace | null> {
    const [row] = await rows('SELECT runs_per_day, days_after FROM approval_pace WHERE approval_id = ?', approvalId);
    return row ? { runsPerDay: Number(row.runs_per_day), daysAfter: Number(row.days_after) } : null;
  }

  async savePace(approvalId: string, pace: Pace, nowMs: number): Promise<void> {
    await affected(
      `INSERT INTO approval_pace (approval_id, runs_per_day, days_after, updated_at) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE runs_per_day = VALUES(runs_per_day), days_after = VALUES(days_after), updated_at = VALUES(updated_at)`,
      approvalId,
      pace.runsPerDay,
      pace.daysAfter,
      dateTime(nowMs),
    );
  }

  async getUpdate(id: string): Promise<StoredUpdate | null> {
    const [row] = await rows(`${SqlStore.UPDATE_SELECT} WHERE u.id = ?`, id);
    return row ? this.toUpdate(row) : null;
  }

  async getUpdateByIssue(issueId: string): Promise<StoredUpdate | null> {
    const [row] = await rows(`${SqlStore.UPDATE_SELECT} WHERE u.issue_id = ?`, issueId);
    return row ? this.toUpdate(row) : null;
  }

  async listUpdates(): Promise<StoredUpdate[]> {
    return (await rows(`${SqlStore.UPDATE_SELECT} ORDER BY u.id`)).map((r) => this.toUpdate(r));
  }

  async insertUpdate(update: Omit<StoredUpdate, 'createdMs'>, nowMs: number): Promise<void> {
    await affected(
      `INSERT IGNORE INTO software_update (id, approval_id, summary, issue_id, issue_key, current_revision, created_by_app, created_at)
       VALUES (?, ?, ?, ?, ?, ?, TRUE, ?)`,
      update.id,
      update.approvalId,
      update.summary,
      update.issueId,
      update.issueKey,
      update.currentRevision,
      dateTime(nowMs),
    );
  }

  async getRevision(updateId: string, revision: number): Promise<StoredRevision | null> {
    const [row] = await rows(
      `SELECT ${REVISION_COLUMNS}
       FROM update_revision r JOIN sw_build b ON b.id = r.to_build_id
       WHERE r.update_id = ? AND r.revision = ?`,
      updateId,
      revision,
    );
    return row ? this.toRevision(row) : null;
  }

  async listCurrentRevisions(updateIds: string[]): Promise<StoredRevision[]> {
    const found: StoredRevision[] = [];
    for (const some of inGroups(updateIds, UPDATES_AT_ONCE)) {
      const page = await rows(
        `SELECT ${REVISION_COLUMNS}
         FROM update_revision r
         JOIN (SELECT update_id, MAX(revision) AS revision FROM update_revision WHERE update_id IN (${places(some)}) GROUP BY update_id) m
           ON m.update_id = r.update_id AND m.revision = r.revision
         JOIN sw_build b ON b.id = r.to_build_id`,
        ...some,
      );
      found.push(...page.map((r) => this.toRevision(r)));
    }
    return found;
  }

  private toRevision(row: Row): StoredRevision {
    return {
      updateId: str(row.update_id),
      revision: Number(row.revision),
      fromBuildId: str(row.from_build_id),
      buildId: str(row.to_build_id),
      buildSeq: Number(row.seq),
      parameters: json<Record<string, ParamValue>>(row.parameters),
      components: json<Record<string, string>>(row.components),
      createdBy: str(row.created_by),
      createdMs: parseDateTime(row.created_at),
    };
  }

  async insertRevision(revision: StoredRevision, base: RevisionBase): Promise<boolean> {
    const at = dateTime(revision.createdMs);
    // The build id is unique per attempt, so a losing save leaves only an unused build row.
    await affected(
      `INSERT IGNORE INTO sw_build (id, approval_id, seq, lineage, version_label, rxswin, parameters, components, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      revision.buildId,
      base.approvalId,
      revision.buildSeq,
      base.lineage,
      `${revision.updateId} revision ${revision.revision}`,
      base.rxswin,
      JSON.stringify(revision.parameters),
      JSON.stringify(revision.components),
      at,
    );
    const inserted = await affected(
      `INSERT IGNORE INTO update_revision (id, update_id, revision, seq, from_build_id, to_build_id, state, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'saved', ?, ?)`,
      `${revision.updateId}-r${revision.revision}`,
      revision.updateId,
      revision.revision,
      revision.buildSeq,
      revision.fromBuildId,
      revision.buildId,
      revision.createdBy,
      at,
    );
    if (inserted !== 1) return false;
    await affected(
      'UPDATE software_update SET current_revision = GREATEST(current_revision, ?) WHERE id = ?',
      revision.revision,
      revision.updateId,
    );
    return true;
  }

  private toTask(r: Row): TaskRecord {
    return {
      id: str(r.id),
      updateId: str(r.update_id),
      caseId: str(r.case_id),
      state: str(r.state) as TaskState,
      issueId: str(r.issue_id),
      issueKey: str(r.issue_key),
      target: json<TaskTarget>(r.target),
    };
  }

  async listTasks(updateId: string): Promise<TaskRecord[]> {
    return (await rows('SELECT * FROM task_operation WHERE update_id = ? ORDER BY case_id', updateId)).map((r) => this.toTask(r));
  }

  async getTaskByIssue(issueIdOrKey: string): Promise<TaskRecord | null> {
    // An id is a number and a key is not, so one value never means two issues.
    const [row] = await rows('SELECT * FROM task_operation WHERE issue_id = ? OR issue_key = ? LIMIT 1', issueIdOrKey, issueIdOrKey);
    return row ? this.toTask(row) : null;
  }

  async saveTask(task: TaskRecord, nowMs: number): Promise<void> {
    const at = dateTime(nowMs);
    await affected(
      `INSERT INTO task_operation (id, update_id, case_id, state, issue_id, issue_key, target, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE state = VALUES(state), issue_id = VALUES(issue_id), issue_key = VALUES(issue_key),
         target = VALUES(target), updated_at = VALUES(updated_at)`,
      task.id,
      task.updateId,
      task.caseId,
      task.state,
      task.issueId,
      task.issueKey,
      JSON.stringify(task.target),
      at,
      at,
    );
  }

  async listBuilds(approvalId: string): Promise<Build[]> {
    return (
      await rows('SELECT id, seq, lineage, rxswin, parameters, components FROM sw_build WHERE approval_id = ?', approvalId)
    ).map((r) => ({
      id: str(r.id),
      seq: Number(r.seq),
      lineage: str(r.lineage),
      rxswin: str(r.rxswin),
      parameters: json<Record<string, ParamValue>>(r.parameters),
      components: json<Record<string, string>>(r.components),
    }));
  }

  async listRuns(approvalId: string): Promise<TestRun[]> {
    const found: Row[] = [];
    for (let after = -1, more = true; more; ) {
      const page = await rows(`SELECT * FROM test_run WHERE approval_id = ? AND evidence_seq > ? ORDER BY evidence_seq LIMIT ${RUNS_AT_ONCE}`, approvalId, after);
      found.push(...page);
      more = page.length === RUNS_AT_ONCE;
      after = Number(page.at(-1)?.evidence_seq ?? after);
    }
    return found.map((r) => ({
      id: str(r.id),
      caseId: str(r.case_id),
      buildId: str(r.build_id),
      vehicleVariant: str(r.vehicle_variant),
      testPlanRevision: str(r.test_plan_revision),
      parameterSnapshot: json<Record<string, ParamValue>>(r.parameter_snapshot),
      componentSnapshot: json<Record<string, string>>(r.component_snapshot),
      setup: json<MeasuredSetup>(r.setup),
      impactSpeed: Number(r.impact_speed),
      checks: json<CheckResult[]>(r.check_results),
      date: dateOnly(r.run_date),
      source: { ref: str(r.source_ref), ...(r.source_issue_id ? { issueId: str(r.source_issue_id) } : {}) },
    }));
  }

  async insertRun(approvalId: string, run: TestRun, evidenceSeq: number, nowMs: number): Promise<boolean> {
    const inserted = await affected(
      `INSERT IGNORE INTO test_run (id, approval_id, case_id, build_id, vehicle_variant, test_plan_revision,
         parameter_snapshot, component_snapshot, setup, impact_speed, check_results, run_date, source_ref,
         source_issue_id, evidence_seq, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      run.id,
      approvalId,
      run.caseId,
      run.buildId,
      run.vehicleVariant,
      run.testPlanRevision,
      JSON.stringify(run.parameterSnapshot),
      JSON.stringify(run.componentSnapshot),
      JSON.stringify(run.setup),
      run.impactSpeed,
      JSON.stringify(run.checks),
      run.date,
      run.source.ref,
      run.source.issueId ?? null,
      evidenceSeq,
      dateTime(nowMs),
    );
    return inserted === 1;
  }

  async listResolutions(approvalId: string): Promise<Resolution[]> {
    return (await rows('SELECT * FROM resolution WHERE approval_id = ? ORDER BY evidence_seq', approvalId)).map((r) => ({
      id: str(r.id),
      evidenceId: str(r.evidence_id),
      kind: str(r.kind) as Resolution['kind'],
      technicalServiceRef: str(r.technical_service_ref),
      note: str(r.note),
      reviewer: str(r.reviewer),
      resolvedAt: new Date(parseDateTime(r.resolved_at)).toISOString(),
    }));
  }

  async insertResolution(approvalId: string, resolution: Resolution, evidenceSeq: number): Promise<boolean> {
    const inserted = await affected(
      `INSERT IGNORE INTO resolution (id, approval_id, evidence_id, kind, technical_service_ref, note, reviewer, resolved_at, evidence_seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      resolution.id,
      approvalId,
      resolution.evidenceId,
      resolution.kind,
      resolution.technicalServiceRef,
      resolution.note,
      resolution.reviewer,
      dateTime(Date.parse(resolution.resolvedAt)),
      evidenceSeq,
    );
    return inserted === 1;
  }

  async listAssumptions(approvalId: string): Promise<AssumptionEntry[]> {
    const found = await rows('SELECT document FROM assumption_entry WHERE approval_id = ? ORDER BY created_at, id', approvalId);
    return found.map((r) => json<AssumptionEntry>(r.document));
  }

  async insertAssumption(approvalId: string, assumption: AssumptionEntry, nowMs: number): Promise<boolean> {
    const inserted = await affected(
      'INSERT IGNORE INTO assumption_entry (id, approval_id, document, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
      assumption.id,
      approvalId,
      JSON.stringify(assumption),
      assumption.reviewer,
      dateTime(nowMs),
    );
    return inserted === 1;
  }

  async listWithdrawals(approvalId: string): Promise<Withdrawal[]> {
    return (await rows('SELECT * FROM assumption_withdrawal WHERE approval_id = ?', approvalId)).map((r) => ({
      assumptionId: str(r.assumption_id),
      reason: str(r.reason),
      reviewer: str(r.reviewer),
      date: dateOnly(r.withdrawn_on),
    }));
  }

  async insertWithdrawal(approvalId: string, w: Withdrawal): Promise<boolean> {
    const inserted = await affected(
      'INSERT IGNORE INTO assumption_withdrawal (assumption_id, approval_id, reason, reviewer, withdrawn_on) VALUES (?, ?, ?, ?, ?)',
      w.assumptionId,
      approvalId,
      w.reason,
      w.reviewer,
      w.date,
    );
    return inserted === 1;
  }

  async listRecords(updateId: string): Promise<AssessmentRecord[]> {
    return this.toRecords(await rows('SELECT * FROM assessment_record WHERE update_id = ? ORDER BY saved_at, id', updateId));
  }

  async listLatestRecords(approvalId: string, status?: AuthorityStatus): Promise<AssessmentRecord[]> {
    const heads = await rows(
      'SELECT r.id, r.update_id, r.authority_status FROM assessment_record r JOIN software_update u ON u.id = r.update_id WHERE u.approval_id = ?',
      approvalId,
    );
    return this.latestOf(heads, status);
  }

  async listLatestRecordsOf(updateIds: string[]): Promise<AssessmentRecord[]> {
    const heads: Row[] = [];
    for (const some of inGroups(updateIds, UPDATES_AT_ONCE)) {
      heads.push(...(await rows(`SELECT id, update_id, authority_status FROM assessment_record WHERE update_id IN (${places(some)})`, ...some)));
    }
    return this.latestOf(heads);
  }

  /** The newest assessment of each update among these. The ids come first: whole ones hold their evidence, and many do not fit into one answer. */
  private async latestOf(heads: Row[], status?: AuthorityStatus): Promise<AssessmentRecord[]> {
    const latest = new Map<string, { id: string; status: string }>();
    for (const r of heads) {
      const known = latest.get(str(r.update_id));
      if (!known || recordNumber(str(r.id)) > recordNumber(known.id)) latest.set(str(r.update_id), { id: str(r.id), status: str(r.authority_status) });
    }
    const ids = [...latest.values()].filter((r) => status === undefined || r.status === status).map((r) => r.id);
    const found: AssessmentRecord[] = [];
    for (const some of inGroups(ids, RECORDS_AT_ONCE)) {
      found.push(...this.toRecords(await rows(`SELECT * FROM assessment_record WHERE id IN (${places(some)})`, ...some)));
    }
    return found.sort((x, y) => (x.updateId < y.updateId ? -1 : 1));
  }

  /** In the order they were saved. */
  private toRecords(found: Row[]): AssessmentRecord[] {
    return found
      .map((r): AssessmentRecord => {
        const scope = json<ScopeAnswers>(r.scope);
        const notification = json<Omit<AssessmentAnswers, keyof ScopeAnswers | 'authorityStatus'>>(r.notification);
        return {
          id: str(r.id),
          updateId: str(r.update_id),
          revision: Number(r.revision),
          vector: json<InputVector>(r.input_vector),
          digest: str(r.digest),
          ...(r.resealed ? { resealed: json<NonNullable<AssessmentRecord['resealed']>>(r.resealed) } : {}),
          snapshot: json<EvidenceSnapshot>(r.evidence),
          answers: { ...scope, ...notification, authorityStatus: str(r.authority_status) as AssessmentAnswers['authorityStatus'] },
          reviewer: str(r.reviewer),
          savedAt: new Date(parseDateTime(r.saved_at)).toISOString(),
          supersedesId: nullableStr(r.supersedes_id),
        };
      })
      .sort((a, b) => recordNumber(a.id) - recordNumber(b.id));
  }

  async insertRecord(record: AssessmentRecord, approvalId: string, assumptionChanges: number): Promise<boolean> {
    const {
      otherSystems,
      changesFunctions,
      changesApprovalParameter,
      changesInformationPackage,
      rxswinAfter,
      authorityStatus,
      ...notification
    } = record.answers;
    const scope: ScopeAnswers = { otherSystems, changesFunctions, changesApprovalParameter, changesInformationPackage, rxswinAfter };
    const inserted = await affected(
      `INSERT IGNORE INTO assessment_record (id, update_id, revision, input_vector, digest, scope, evidence, notification,
         authority_status, reviewer, saved_at, supersedes_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM DUAL
       WHERE (SELECT COALESCE(MAX(revision), 0) FROM update_revision WHERE update_id = ?) = ?
         AND (SELECT COUNT(*) FROM test_run WHERE approval_id = ?) + (SELECT COUNT(*) FROM resolution WHERE approval_id = ?) = ?
         AND (SELECT COUNT(*) FROM assumption_entry WHERE approval_id = ?)
           + (SELECT COUNT(*) FROM assumption_withdrawal WHERE approval_id = ?) = ?`,
      record.id,
      record.updateId,
      record.revision,
      JSON.stringify(record.vector),
      record.digest,
      JSON.stringify(scope),
      JSON.stringify(record.snapshot),
      JSON.stringify(notification),
      authorityStatus,
      record.reviewer,
      dateTime(Date.parse(record.savedAt)),
      record.supersedesId,
      record.updateId,
      record.vector.revision,
      approvalId,
      approvalId,
      record.vector.evidence,
      approvalId,
      approvalId,
      assumptionChanges,
    );
    return inserted === 1;
  }

  async listSignatures(updateId: string): Promise<Signature[]> {
    const found = await rows('SELECT * FROM record_signature WHERE update_id = ? ORDER BY signed_at, record_id', updateId);
    return found.map((r) => ({
      recordId: str(r.record_id),
      updateId: str(r.update_id),
      digest: str(r.digest),
      decision: str(r.decision) as Signature['decision'],
      note: str(r.note),
      reviewer: str(r.reviewer),
      signedAt: new Date(parseDateTime(r.signed_at)).toISOString(),
    }));
  }

  async insertSignature(s: Signature): Promise<boolean> {
    const inserted = await affected(
      'INSERT IGNORE INTO record_signature (record_id, update_id, digest, decision, note, reviewer, signed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      s.recordId,
      s.updateId,
      s.digest,
      s.decision,
      s.note,
      s.reviewer,
      dateTime(Date.parse(s.signedAt)),
    );
    return inserted === 1;
  }

  async listAccounts(): Promise<StoredAccount[]> {
    const found = await rows(
      `SELECT x.account_id, MIN(x.at) AS since, MAX(p.reported_at) AS reported FROM (
         SELECT created_by AS account_id, created_at AS at FROM update_revision
         UNION ALL SELECT created_by, created_at FROM approval_document
         UNION ALL SELECT created_by, created_at FROM assumption_entry
         UNION ALL SELECT reviewer, CAST(withdrawn_on AS DATETIME) FROM assumption_withdrawal
         UNION ALL SELECT reviewer, resolved_at FROM resolution
         UNION ALL SELECT reviewer, saved_at FROM assessment_record
         UNION ALL SELECT reviewer, signed_at FROM record_signature
         UNION ALL SELECT actor, at FROM audit_log
       ) x LEFT JOIN account_report p ON p.account_id = x.account_id
       GROUP BY x.account_id ORDER BY x.account_id`,
    );
    return found.map((r) => ({
      accountId: str(r.account_id),
      sinceMs: parseDateTime(r.since),
      reportedMs: r.reported === null ? null : parseDateTime(r.reported),
    }));
  }

  async markReported(accountIds: string[], nowMs: number): Promise<void> {
    for (const id of accountIds) {
      await affected(
        'INSERT INTO account_report (account_id, reported_at) VALUES (?, ?) ON DUPLICATE KEY UPDATE reported_at = VALUES(reported_at)',
        id,
        dateTime(nowMs),
      );
    }
  }

  async replaceAccount(accountId: string, by: string): Promise<void> {
    await affected(
      "UPDATE assumption_entry SET document = JSON_SET(document, '$.reviewer', ?), created_by = ? WHERE created_by = ?",
      by,
      by,
      accountId,
    );
    for (const query of [
      'UPDATE update_revision SET created_by = ? WHERE created_by = ?',
      'UPDATE approval_document SET created_by = ? WHERE created_by = ?',
      'UPDATE assumption_withdrawal SET reviewer = ? WHERE reviewer = ?',
      'UPDATE resolution SET reviewer = ? WHERE reviewer = ?',
      'UPDATE record_signature SET reviewer = ? WHERE reviewer = ?',
      'UPDATE audit_log SET actor = ? WHERE actor = ?',
    ]) {
      await affected(query, by, accountId);
    }
    await affected('DELETE FROM account_report WHERE account_id = ?', accountId);
  }

  async replaceRecord(record: AssessmentRecord): Promise<void> {
    await affected(
      'UPDATE assessment_record SET evidence = ?, reviewer = ?, digest = ?, resealed = ? WHERE id = ?',
      JSON.stringify(record.snapshot),
      record.reviewer,
      record.digest,
      record.resealed ? JSON.stringify(record.resealed) : null,
      record.id,
    );
  }

  async clear(approvalId: string): Promise<void> {
    const updates = 'SELECT id FROM software_update WHERE approval_id = ?';
    // Updates and the approval go last: until then the page still shows them, and clearing can be repeated.
    for (const query of [
      `DELETE FROM record_signature WHERE update_id IN (${updates})`,
      `DELETE FROM assessment_record WHERE update_id IN (${updates})`,
      `DELETE FROM task_operation WHERE update_id IN (${updates})`,
      `DELETE FROM update_revision WHERE update_id IN (${updates})`,
      `DELETE FROM watch_state WHERE update_id IN (${updates})`,
      'DELETE FROM resolution WHERE approval_id = ?',
      'DELETE FROM test_run WHERE approval_id = ?',
      'DELETE FROM assumption_entry WHERE approval_id = ?',
      'DELETE FROM assumption_withdrawal WHERE approval_id = ?',
      'DELETE FROM sw_build WHERE approval_id = ?',
      'DELETE FROM approval_pace WHERE approval_id = ?',
    ]) {
      await affected(query, approvalId);
    }
    for (const pattern of operationPatterns(approvalId)) await affected('DELETE FROM issue_operation WHERE subject LIKE ?', pattern);
    await affected('DELETE FROM software_update WHERE approval_id = ?', approvalId);
    await affected('DELETE FROM approval_document WHERE id = ?', approvalId);
  }

  async audit(entry: AuditEntry, nowMs: number): Promise<void> {
    await affected(
      'INSERT INTO audit_log (id, at, actor, action, subject, update_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)',
      crypto.randomUUID(),
      dateTime(nowMs),
      entry.actor,
      entry.action,
      entry.subject,
      entry.updateId ?? null,
      entry.detail ? JSON.stringify(entry.detail) : null,
    );
  }

  async listHistory(updateId: string, approvalId: string, sinceMs: number, limit: number): Promise<HistoryEntry[]> {
    // Entries written before updates were recorded name the update as their subject.
    const found = await rows(
      `SELECT at, actor, action, subject, update_id, detail FROM audit_log
       WHERE (update_id IN (?, ?) OR subject = ? OR subject LIKE ?) AND at >= ? ORDER BY at DESC LIMIT ${Math.trunc(limit)}`,
      updateId,
      approvalId,
      updateId,
      `${updateId}-%`,
      dateTime(sinceMs),
    );
    return found.map((r) => ({
      atMs: parseDateTime(r.at),
      actor: str(r.actor),
      action: str(r.action),
      subject: str(r.subject),
      updateId,
      ...(r.detail ? { detail: json<Record<string, unknown>>(r.detail) } : {}),
    }));
  }

  async getWatch(updateId: string): Promise<WatchState | null> {
    const [row] = await rows('SELECT * FROM watch_state WHERE update_id = ?', updateId);
    return row ? { updateId, vector: str(row.vector), states: json<Record<string, string>>(row.states) } : null;
  }

  async saveWatch(watch: WatchState, nowMs: number): Promise<void> {
    await affected(
      `INSERT INTO watch_state (update_id, vector, states, checked_at) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE vector = VALUES(vector), states = VALUES(states), checked_at = VALUES(checked_at)`,
      watch.updateId,
      watch.vector,
      JSON.stringify(watch.states),
      dateTime(nowMs),
    );
  }
}
