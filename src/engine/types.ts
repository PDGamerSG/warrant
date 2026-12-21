// Core data model for the evidence engine. Everything here is plain data so the
// engine can run identically in a Forge function, in tests and in the reference
// evaluator.

export type Scenario = 'stationary-car' | 'moving-car' | 'crossing-pedestrian' | 'crossing-bicycle';
export type RegulationName = 'UN R152' | 'UN R131';
/** The test groups of UN R152; UN R131 has no bicycle tests. Failed runs are counted per group. */
export type TestGroup = 'car' | 'pedestrian' | 'bicycle';
/**
 * The vehicle classes of UN R131, as the columns of its tables: trucks and buses above 8 t
 * and every N3 (heavy), and the lighter ones, which are derived from a car or van, or brake
 * hydraulically, or neither.
 */
export type HeavyClass = 'light-derived' | 'light-other' | 'light-hydraulic' | 'heavy';
/** Passenger cars and vans up to 3.5 t under UN R152, trucks and buses under UN R131. Speeds and limits differ. */
export type VehicleCategory = 'M1' | 'N1' | HeavyClass;
export type LoadState = 'max-mass' | 'running-order';

/**
 * Function identifier used by influence declarations. "aeb" means every test group;
 * "aeb.pedestrian" and the like mean that group only.
 */
export const AEB = 'aeb';

export type CheckId =
  | 'impact-speed'
  | 'warning-timing'
  | 'warning-modes'
  | 'braking-demand'
  | 'activation';

/** A nominal speed in km/h with its permitted tolerance. */
export interface SpeedSpec {
  nominal: number;
  plus: number;
  minus: number;
}

export interface TestCase {
  id: string;
  category: VehicleCategory;
  scenario: Scenario;
  load: LoadState;
  subjectSpeed: SpeedSpec;
  /** Null for a stationary target. */
  targetSpeed: SpeedSpec | null;
  paragraphs: string[];
  checks: CheckId[];
}

export interface Approval {
  id: string;
  name: string;
  regulation: RegulationName;
  series: '02';
  supplement: number;
  sourceRef: string;
  vehicleVariant: string;
  testPlanRevision: string;
  baselineLineage: string;
  rxswin: string;
  cases: TestCase[];
  /** The highest speed the vehicle can go, km/h. UN R131 ends its tests there. */
  maxDesignSpeed?: number;
  /** The number on the approval certificate, when the manufacturer stores it. */
  approvalNumber?: string;
}

export type ParamValue = number | string;

/** Who says what an item influences, when and why. A wrong declaration hides a real impact. */
export interface Declaration {
  by: string;
  date: string;
  basis: string;
}

/** What a lab measures of a value on the track: how long before impact braking begins, or the warning comes. */
export type MeasuredAs = 'brake-start' | 'warning';

export interface ParameterDef {
  key: string;
  /** Plain name, such as "Brake threshold". */
  label: string;
  unit: string;
  /** Functions this parameter influences. Null means undeclared: it influences every function. */
  influences: string[] | null;
  declaration?: Declaration;
  /** Other regulations this value also serves, such as "UN R79". Not assessed, only named. */
  regulations?: string[];
  /** True when the parameter bounds where the function activates (for example maximum activation speed). */
  boundsActivation?: boolean;
  /** Set for a time before impact that a lab can measure (src/evidence/software-doubt.ts). */
  measuredAs?: MeasuredAs;
}

export interface ComponentDef {
  key: string;
  /** Plain name, such as "Braking controller". */
  label: string;
  /** Null means undeclared: it influences every function. */
  influences: string[] | null;
  declaration?: Declaration;
  /** Other regulations this component also serves, such as "UN R79". Not assessed, only named. */
  regulations?: string[];
}

export interface Build {
  id: string;
  /** Monotonic sequence number. Orders builds; content hashes never do. */
  seq: number;
  lineage: string;
  rxswin: string;
  parameters: Record<string, ParamValue>;
  /** Component key to version. */
  components: Record<string, string>;
}

export interface UpdateRevision {
  updateId: string;
  revision: number;
  fromBuild: Build;
  toBuild: Build;
}

export interface MeasuredSetup {
  /** Actual subject vehicle speed, km/h. */
  subjectSpeed: number;
  /** Actual target speed, km/h. Null or 0 for a stationary target. */
  targetSpeed: number | null;
  load: LoadState;
  lateralOffsetM: number;
  straightApproachS: number;
  ttcAtFunctionalStartS: number;
  surface: 'dry' | 'wet';
  slopePercent: number;
  ambientC: number;
  lightLux: number;
  fuelPercent: number;
  /** Time to collision when braking began, seconds, if the lab recorded it. */
  brakeStartTtcS?: number;
  /** Time to collision when the driver was warned, seconds, if the lab recorded it. */
  warningTtcS?: number;
}

export interface CheckResult {
  check: CheckId;
  /** For boolean checks. Ignored for impact-speed, which is judged from impactSpeed. */
  passed: boolean;
}

export interface EvidenceSource {
  /** Lab report or Technical Service report reference. */
  ref: string;
  /** Jira issue ID holding the source, when there is one. */
  issueId?: string;
}

export interface TestRun {
  id: string;
  caseId: string;
  buildId: string;
  vehicleVariant: string;
  testPlanRevision: string;
  parameterSnapshot: Record<string, ParamValue>;
  componentSnapshot: Record<string, string>;
  setup: MeasuredSetup;
  /** Maximum relative impact speed measured, km/h. 0 when there was no impact. */
  impactSpeed: number;
  checks: CheckResult[];
  date: string;
  source: EvidenceSource;
}

/** An eligible Technical Service report that records a case as passed or failed for a build. */
export interface TestReport {
  id: string;
  caseId: string;
  buildId: string;
  vehicleVariant: string;
  testPlanRevision: string;
  passed: boolean;
  date: string;
  source: EvidenceSource;
}

export interface Assumption {
  id: string;
  parameter: string;
  lo: number;
  hi: number;
  caseIds: string[];
  /** Values of every other influencing parameter. One left out makes the assumption unusable. */
  baseline: Record<string, ParamValue>;
  /** Versions of every influencing component. One left out makes the assumption unusable. */
  baselineComponents: Record<string, string>;
  basis: string;
  /** A name, or the Jira account id of the reviewer when `byAccount` is set. */
  reviewer: string;
  byAccount?: boolean;
  approvedAt: string;
  expiresAt?: string;
  withdrawnAt?: string;
}

/** A named engineer's word that two versions of a component differ in nothing that matters to braking, except values listed as changed. */
export interface VersionStatement {
  kind: 'same-braking';
  id: string;
  /** Component key. */
  component: string;
  from: string;
  to: string;
  basis: string;
  /** A name, or the Jira account id of the reviewer when `byAccount` is set. */
  reviewer: string;
  byAccount?: boolean;
  approvedAt: string;
  withdrawnAt?: string;
}

export interface Resolution {
  id: string;
  /** Run or report the resolution answers. */
  evidenceId: string;
  /**
   * setup-fault: the cause was a deviation in the test setup.
   * accepted-explanation: any other cause. Runs driven before the failure do not answer it.
   */
  kind: 'setup-fault' | 'accepted-explanation';
  /** The Technical Service's reference; R152 6.10.2 has the cause analysed together with it. */
  technicalServiceRef: string;
  note: string;
  reviewer: string;
  resolvedAt: string;
}

export interface AccessView {
  /** Source refs the app cannot read (missing, deleted, revoked). */
  appCannotRead: ReadonlySet<string>;
  /** Source refs the current viewer cannot read. */
  viewerCannotRead: ReadonlySet<string>;
}

export interface EvidenceSet {
  builds: Build[];
  runs: TestRun[];
  reports: TestReport[];
  assumptions: Assumption[];
  /** Versions of a component that are the same for braking. */
  statements?: VersionStatement[];
  resolutions: Resolution[];
}

export type CaseState =
  | 'carried-forward'
  | 'carried-forward-under-assumption'
  | 'needs-evidence'
  | 'on-hold'
  | 'evidence-restricted'
  | 'unable-to-verify';

export type NeedsEvidenceReason =
  | 'no-compatible-evidence'
  | 'second-run-needed'
  | 'passes-before-failure'
  | 'failed-on-new-values'
  | 'assumption-has-failures'
  | 'outside-assumption-range'
  | 'assumption-baseline-mismatch'
  | 'no-assumption-for-case'
  | 'multiple-parameters-changed'
  | 'component-changed';

/** Why a case is on hold. Only an unresolved failure can be released by a resolution. */
export type HoldReason = 'unresolved-failure' | 'failed-twice';

export type IncompatibleReason =
  | 'other-case'
  | 'other-variant'
  | 'other-test-plan'
  | 'other-lineage'
  | 'unknown-build'
  | 'setup-outside-conditions';

export interface Difference {
  parameters: string[];
  components: string[];
}

export interface CaseResult {
  caseId: string;
  state: CaseState;
  /** Set when state is needs-evidence. */
  reason?: NeedsEvidenceReason;
  /** Set when state is on-hold. */
  holdReason?: HoldReason;
  /** New passing runs the case needs. For a case on hold: the runs it still needs once its failures are resolved. */
  runsNeeded: number;
  /** Runs or report that support the state (carried forward) or cause it (on hold). */
  citedEvidence: string[];
  assumptionId?: string;
  /** Compatible evidence considered, with its differences against the target build. */
  considered: Array<{ id: string; kind: 'run' | 'report'; passed: boolean; diff: Difference; resolved: boolean }>;
  /** Evidence set aside before the checks, with the reason. */
  history: Array<{ id: string; kind: 'run' | 'report'; reason: IncompatibleReason }>;
}

export interface UpdateResult {
  updateId: string;
  revision: number;
  cases: CaseResult[];
  counts: Record<CaseState, number>;
  /** True when no parameter or component that influences AEB changed between the builds. */
  noImpactIdentified: boolean;
  /** True when a parameter tagged as bounding activation changed. */
  activationRangeChanged: boolean;
  changedParameters: string[];
  changedComponents: string[];
  /** Null when part of the evidence is hidden. */
  runCounts: RunCounts | null;
}

/**
 * Compatible runs performed and failed in each test group, resolved failures included.
 * R152 6.10.1 limits the failed share per group.
 */
export type RunCounts = Partial<Record<TestGroup, { performed: number; failed: number }>>;
