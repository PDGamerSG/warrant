// Forge SQL schema. Each migration is one idempotent DDL statement, applied in
// order by migrationRunner from an async consumer (see src/setup/schema.ts).
// IDs are app-generated strings: Forge SQL discourages AUTO_INCREMENT keys.

export const MIGRATIONS: ReadonlyArray<readonly [name: string, ddl: string]> = [
  [
    'v001_create_approval',
    `CREATE TABLE IF NOT EXISTS approval (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      regulation VARCHAR(32) NOT NULL,
      series VARCHAR(8) NOT NULL,
      supplement INT NOT NULL,
      source_ref VARCHAR(255) NOT NULL,
      vehicle_variant VARCHAR(128) NOT NULL,
      test_plan_revision VARCHAR(64) NOT NULL,
      baseline_lineage VARCHAR(128) NOT NULL,
      baseline_build_id VARCHAR(64) NOT NULL,
      rxswin VARCHAR(128) NOT NULL,
      created_at DATETIME NOT NULL
    )`,
  ],
  [
    'v002_create_test_case',
    `CREATE TABLE IF NOT EXISTS test_case (
      id VARCHAR(64) NOT NULL,
      approval_id VARCHAR(64) NOT NULL,
      scenario VARCHAR(32) NOT NULL,
      load_state VARCHAR(32) NOT NULL,
      subject_nominal DECIMAL(5,1) NOT NULL,
      subject_plus DECIMAL(4,1) NOT NULL,
      subject_minus DECIMAL(4,1) NOT NULL,
      target_nominal DECIMAL(5,1) NULL,
      target_plus DECIMAL(4,1) NULL,
      target_minus DECIMAL(4,1) NULL,
      paragraphs VARCHAR(255) NOT NULL,
      check_ids JSON NOT NULL,
      PRIMARY KEY (approval_id, id)
    )`,
  ],
  [
    'v003_create_parameter_def',
    `CREATE TABLE IF NOT EXISTS parameter_def (
      approval_id VARCHAR(64) NOT NULL,
      param_key VARCHAR(128) NOT NULL,
      unit VARCHAR(32) NOT NULL,
      influences JSON NULL,
      bounds_activation BOOLEAN NOT NULL DEFAULT FALSE,
      PRIMARY KEY (approval_id, param_key)
    )`,
  ],
  [
    'v004_create_component_def',
    `CREATE TABLE IF NOT EXISTS component_def (
      approval_id VARCHAR(64) NOT NULL,
      component_key VARCHAR(128) NOT NULL,
      influences JSON NULL,
      PRIMARY KEY (approval_id, component_key)
    )`,
  ],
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
    'v009_create_test_report',
    `CREATE TABLE IF NOT EXISTS test_report (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      approval_id VARCHAR(64) NOT NULL,
      case_id VARCHAR(64) NOT NULL,
      build_id VARCHAR(64) NOT NULL,
      vehicle_variant VARCHAR(128) NOT NULL,
      test_plan_revision VARCHAR(64) NOT NULL,
      passed BOOLEAN NOT NULL,
      report_date DATE NOT NULL,
      source_ref VARCHAR(255) NOT NULL,
      source_issue_id VARCHAR(32) NULL,
      evidence_seq BIGINT NOT NULL,
      KEY idx_report_case (approval_id, case_id)
    )`,
  ],
  [
    'v010_create_assumption',
    `CREATE TABLE IF NOT EXISTS assumption (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      approval_id VARCHAR(64) NOT NULL,
      param_key VARCHAR(128) NOT NULL,
      lo DECIMAL(12,4) NOT NULL,
      hi DECIMAL(12,4) NOT NULL,
      case_ids JSON NOT NULL,
      baseline JSON NOT NULL,
      basis TEXT NOT NULL,
      reviewer VARCHAR(128) NOT NULL,
      approved_at DATE NOT NULL,
      expires_at DATE NULL,
      withdrawn_at DATE NULL,
      assumption_seq BIGINT NOT NULL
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
    'v012_create_evaluation',
    `CREATE TABLE IF NOT EXISTS evaluation (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      update_id VARCHAR(64) NOT NULL,
      revision INT NOT NULL,
      update_seq BIGINT NOT NULL,
      evidence_seq BIGINT NOT NULL,
      assumption_seq BIGINT NOT NULL,
      profile_seq BIGINT NOT NULL,
      result JSON NOT NULL,
      computed_at DATETIME NOT NULL,
      published BOOLEAN NOT NULL DEFAULT FALSE,
      KEY idx_evaluation_update (update_id, revision)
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
