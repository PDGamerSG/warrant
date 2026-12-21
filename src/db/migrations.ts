// Forge SQL schema. Each migration is one idempotent DDL statement, applied in
// order by migrationRunner from an async consumer (see src/setup/schema.ts).
// IDs are app-generated strings: Forge SQL discourages AUTO_INCREMENT keys.

export const MIGRATIONS: ReadonlyArray<readonly [name: string, ddl: string]> = [
  [
    'v005_create_build',
    `CREATE TABLE IF NOT EXISTS sw_build (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      approval_id VARCHAR(64) NOT NULL,
      seq BIGINT NOT NULL,
      lineage VARCHAR(128) NOT NULL,
      version_label VARCHAR(128) NOT NULL,
      rxswin VARCHAR(128) NOT NULL,
      parameters JSON NOT NULL,
      components JSON NOT NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uq_build_seq (approval_id, seq)
    )`,
  ],
  [
    'v006_create_software_update',
    `CREATE TABLE IF NOT EXISTS software_update (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      approval_id VARCHAR(64) NOT NULL,
      issue_id VARCHAR(32) NOT NULL,
      issue_key VARCHAR(64) NOT NULL,
      current_revision INT NOT NULL,
      created_by_app BOOLEAN NOT NULL DEFAULT FALSE,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uq_update_issue (issue_id)
    )`,
  ],
  [
    'v007_create_update_revision',
    `CREATE TABLE IF NOT EXISTS update_revision (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      update_id VARCHAR(64) NOT NULL,
      revision INT NOT NULL,
      seq BIGINT NOT NULL,
      from_build_id VARCHAR(64) NOT NULL,
      to_build_id VARCHAR(64) NOT NULL,
      state VARCHAR(16) NOT NULL,
      created_by VARCHAR(128) NOT NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uq_revision (update_id, revision)
    )`,
  ],
  [
    'v008_create_test_run',
    `CREATE TABLE IF NOT EXISTS test_run (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      approval_id VARCHAR(64) NOT NULL,
      case_id VARCHAR(64) NOT NULL,
      build_id VARCHAR(64) NOT NULL,
      vehicle_variant VARCHAR(128) NOT NULL,
      test_plan_revision VARCHAR(64) NOT NULL,
      parameter_snapshot JSON NOT NULL,
      component_snapshot JSON NOT NULL,
      setup JSON NOT NULL,
      impact_speed DECIMAL(5,1) NOT NULL,
      check_results JSON NOT NULL,
      run_date DATE NOT NULL,
      source_ref VARCHAR(255) NOT NULL,
      source_issue_id VARCHAR(32) NULL,
      evidence_seq BIGINT NOT NULL,
      created_at DATETIME NOT NULL,
      KEY idx_run_case (approval_id, case_id)
    )`,
  ],
  [
    'v011_create_resolution',
    `CREATE TABLE IF NOT EXISTS resolution (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      evidence_id VARCHAR(64) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      note TEXT NOT NULL,
      reviewer VARCHAR(128) NOT NULL,
      resolved_at DATETIME NOT NULL,
      evidence_seq BIGINT NOT NULL,
      KEY idx_resolution_evidence (evidence_id)
    )`,
  ],
  [
    'v013_create_assessment_record',
    `CREATE TABLE IF NOT EXISTS assessment_record (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      update_id VARCHAR(64) NOT NULL,
      revision INT NOT NULL,
      input_vector JSON NOT NULL,
      digest CHAR(64) NOT NULL,
      scope JSON NOT NULL,
      evidence JSON NOT NULL,
      notification JSON NOT NULL,
      authority_status VARCHAR(32) NOT NULL,
      reviewer VARCHAR(128) NOT NULL,
      saved_at DATETIME NOT NULL,
      supersedes_id VARCHAR(64) NULL,
      KEY idx_record_update (update_id)
    )`,
  ],
  [
    'v014_create_task_operation',
    `CREATE TABLE IF NOT EXISTS task_operation (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      update_id VARCHAR(64) NOT NULL,
      case_id VARCHAR(64) NOT NULL,
      state VARCHAR(24) NOT NULL,
      issue_id VARCHAR(32) NULL,
      issue_key VARCHAR(64) NULL,
      target JSON NOT NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY uq_task_case (update_id, case_id)
    )`,
  ],
  [
    'v015_create_sequence_counter',
    `CREATE TABLE IF NOT EXISTS sequence_counter (
      name VARCHAR(64) NOT NULL PRIMARY KEY,
      value BIGINT NOT NULL
    )`,
  ],
  [
    'v016_create_audit_log',
    `CREATE TABLE IF NOT EXISTS audit_log (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      at DATETIME NOT NULL,
      actor VARCHAR(128) NOT NULL,
      action VARCHAR(64) NOT NULL,
      subject VARCHAR(128) NOT NULL,
      detail JSON NULL,
      KEY idx_audit_at (at)
    )`,
  ],
  [
    // Exactly-once record for every issue Warrant creates (src/jira/create-once.ts).
    'v017_create_issue_operation',
    `CREATE TABLE IF NOT EXISTS issue_operation (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      subject VARCHAR(191) NOT NULL,
      state VARCHAR(24) NOT NULL,
      issue_id VARCHAR(32) NULL,
      issue_key VARCHAR(64) NULL,
      updated_ms BIGINT NOT NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uq_operation_subject (subject)
    )`,
  ],
  [
    'v018_add_resolution_reference',
    'ALTER TABLE resolution ADD COLUMN IF NOT EXISTS technical_service_ref VARCHAR(255) NULL',
  ],
  ['v019_add_update_summary', 'ALTER TABLE software_update ADD COLUMN IF NOT EXISTS summary VARCHAR(255) NULL'],
  [
    // One approval set up by a reviewer: its whole catalog as one document, never edited.
    'v020_create_approval_document',
    `CREATE TABLE IF NOT EXISTS approval_document (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      issue_id VARCHAR(32) NOT NULL,
      issue_key VARCHAR(64) NOT NULL,
      document JSON NOT NULL,
      created_by VARCHAR(128) NOT NULL,
      created_at DATETIME NOT NULL
    )`,
  ],
  [
    'v021_add_resolution_approval',
    "ALTER TABLE resolution ADD COLUMN IF NOT EXISTS approval_id VARCHAR(64) NOT NULL DEFAULT 'sample-approval'",
  ],
  [
    'v022_create_assumption_entry',
    `CREATE TABLE IF NOT EXISTS assumption_entry (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      approval_id VARCHAR(64) NOT NULL,
      document JSON NOT NULL,
      created_by VARCHAR(128) NOT NULL,
      created_at DATETIME NOT NULL,
      KEY idx_assumption_approval (approval_id)
    )`,
  ],
  [
    'v023_create_assumption_withdrawal',
    `CREATE TABLE IF NOT EXISTS assumption_withdrawal (
      assumption_id VARCHAR(64) NOT NULL PRIMARY KEY,
      approval_id VARCHAR(64) NOT NULL,
      reason TEXT NOT NULL,
      reviewer VARCHAR(128) NOT NULL,
      withdrawn_on DATE NOT NULL,
      KEY idx_withdrawal_approval (approval_id)
    )`,
  ],
  ['v024_add_audit_update', 'ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS update_id VARCHAR(64) NULL'],
  [
    // What the daily check saw last, so it speaks up only when an answer changed by itself.
    'v025_create_watch_state',
    `CREATE TABLE IF NOT EXISTS watch_state (
      update_id VARCHAR(64) NOT NULL PRIMARY KEY,
      vector VARCHAR(255) NOT NULL,
      states JSON NOT NULL,
      checked_at DATETIME NOT NULL
    )`,
  ],
  [
    // When each stored account id was last reported to Atlassian (src/privacy/accounts.ts).
    'v026_create_account_report',
    `CREATE TABLE IF NOT EXISTS account_report (
      account_id VARCHAR(128) NOT NULL PRIMARY KEY,
      reported_at DATETIME NOT NULL
    )`,
  ],
  ['v027_add_record_resealed', 'ALTER TABLE assessment_record ADD COLUMN IF NOT EXISTS resealed JSON NULL'],
  [
    // One second signature for each assessment, so two people cannot both be the second one.
    'v028_create_record_signature',
    `CREATE TABLE IF NOT EXISTS record_signature (
      record_id VARCHAR(64) NOT NULL PRIMARY KEY,
      update_id VARCHAR(64) NOT NULL,
      digest CHAR(64) NOT NULL,
      decision VARCHAR(16) NOT NULL,
      note TEXT NOT NULL,
      reviewer VARCHAR(128) NOT NULL,
      signed_at DATETIME NOT NULL,
      KEY idx_signature_update (update_id)
    )`,
  ],
  [
    // How many runs a team drives in a day (src/approvals/pace.ts). It changes no decision.
    'v029_create_approval_pace',
    `CREATE TABLE IF NOT EXISTS approval_pace (
      approval_id VARCHAR(64) NOT NULL PRIMARY KEY,
      runs_per_day INT NOT NULL,
      days_after INT NOT NULL,
      updated_at DATETIME NOT NULL
    )`,
  ],
];

const last = MIGRATIONS[MIGRATIONS.length - 1];
if (!last) throw new Error('No migrations defined');
export const REQUIRED_SCHEMA_VERSION: string = last[0];

/** The part of @forge/sql's migrationRunner this module uses. */
export interface MigrationQueue<T extends MigrationQueue<T>> {
  enqueue(name: string, ddl: string): T;
}

export function enqueueAll<T extends MigrationQueue<T>>(runner: T): T {
  return MIGRATIONS.reduce<T>((r, [name, ddl]) => r.enqueue(name, ddl), runner);
}

export interface SchemaStatus {
  state: 'ready' | 'pending';
  applied: number;
  required: number;
  missing: string[];
}

export function schemaStatus(appliedNames: readonly string[]): SchemaStatus {
  const applied = new Set(appliedNames);
  const missing = MIGRATIONS.map(([name]) => name).filter((name) => !applied.has(name));
  return {
    state: missing.length === 0 ? 'ready' : 'pending',
    applied: MIGRATIONS.length - missing.length,
    required: MIGRATIONS.length,
    missing,
  };
}
