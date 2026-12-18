// Fictional sample approval for demos and tests. Every test result here is
// invented and labelled SAMPLE; only the case matrix comes from UN R152.

import type { EvaluateInput } from '../engine/evaluate';
import { MODELED_CASES } from '../engine/regulation';
import { applyChange, type BuildChange } from '../engine/revision';
import type {
  Approval,
  Assumption,
  Build,
  CheckId,
  ComponentDef,
  ParameterDef,
  ParamValue,
  Resolution,
  TestCase,
  TestRun,
} from '../engine/types';

export const SAMPLE_APPROVAL: Approval = {
  id: 'sample-approval',
  name: 'Sample M1 AEBS approval (fictional)',
  regulation: 'UN R152',
  series: '02',
  supplement: 3,
  sourceRef: 'OJ L 2024/2497',
  vehicleVariant: 'Sample hatchback, 1.5 L, LHD',
  testPlanRevision: 'TP-AEB-03',
  baselineLineage: 'aeb-main',
  rxswin: 'R152-SAMPLE-0001',
  cases: MODELED_CASES,
};

const REVIEWED = { by: 'System engineer (sample)', date: '2026-02-03' };

export const SAMPLE_PARAMETERS: ParameterDef[] = [
  { key: 'aeb.ttc_brake_s', label: 'Brake threshold', unit: 's', influences: ['aeb'] },
  { key: 'aeb.warn_lead_s', label: 'Warning lead time', unit: 's', influences: ['aeb'] },
  { key: 'aeb.max_speed_kph', label: 'Highest active speed', unit: 'km/h', influences: ['aeb'], boundsActivation: true },
  { key: 'ivi.theme', label: 'Display theme', unit: '', influences: ['infotainment'], declaration: { ...REVIEWED, basis: 'Interface review IR-31 (sample): not read by any braking function.' } },
];

export const SAMPLE_COMPONENTS: ComponentDef[] = [
  { key: 'aeb-ctrl', label: 'Braking controller', influences: ['aeb'] },
  { key: 'ivi-app', label: 'Media app', influences: ['infotainment'], declaration: { ...REVIEWED, basis: 'Interface review IR-31 (sample): no signal to the braking controller.' } },
];

/** The approved software. Every update starts from it. */
export const BASELINE: Build = {
  id: 'sample-b0',
  seq: 1,
  lineage: 'aeb-main',
  rxswin: 'R152-SAMPLE-0001',
  parameters: { 'aeb.ttc_brake_s': 1.2, 'aeb.warn_lead_s': 2.0, 'aeb.max_speed_kph': 60, 'ivi.theme': 'dark' },
  components: { 'aeb-ctrl': '4.1.0', 'ivi-app': '9.0.0' },
};

/** Calibration study build: brake threshold 1.1 s, otherwise identical to the baseline. */
const B_STUDY: Build = applyChange(BASELINE, { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} }, 'sample-b-cal-110', 2);

export const SAMPLE_BUILDS: Build[] = [BASELINE, B_STUDY];

const ALL: CheckId[] = ['impact-speed', 'warning-timing', 'warning-modes', 'braking-demand', 'activation'];
const caseById = (id: string): TestCase => {
  const c = MODELED_CASES.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown case ${id}`);
  return c;
};

let runNo = 0;
/** A passing run inside the case's conditions; measured speed is offset inside the tolerance. */
function sampleRun(caseId: string, on: Build, speedOffset: number, impactSpeed = 0, date = '2026-03-12'): TestRun {
  const c = caseById(caseId);
  runNo += 1;
  const id = `sample-run-${String(runNo).padStart(3, '0')}`;
  return {
    id,
    caseId,
    buildId: on.id,
    vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
    testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
    parameterSnapshot: { ...on.parameters },
    componentSnapshot: { ...on.components },
    setup: {
      subjectSpeed: c.subjectSpeed.nominal + speedOffset,
      targetSpeed: c.targetSpeed ? c.targetSpeed.nominal - 0.6 : null,
      load: c.load,
      lateralOffsetM: 0.06,
      straightApproachS: 3.2,
      ttcAtFunctionalStartS: 4.6,
      surface: 'dry',
      slopePercent: 0.4,
      ambientC: 17,
      lightLux: 24000,
      fuelPercent: 85,
    },
    impactSpeed,
    checks: ALL.map((check) => ({ check, passed: true })),
    date,
    source: { ref: `SAMPLE-LAB-${String(runNo).padStart(4, '0')}` },
  };
}

/** Offset inside the tolerance: +0.6 for +2/-0 speeds, -0.7 for +0/-2 speeds. */
const offset = (c: TestCase) => (c.subjectSpeed.plus > 0 ? 0.6 : -0.7);
/** Stationary 60 km/h is allowed up to 35 km/h impact; the sample car mitigates to 9 km/h. */
const impact = (c: TestCase) => (c.scenario === 'stationary-car' && c.subjectSpeed.nominal === 60 ? 9 : 0);

export const SAMPLE_RUNS: TestRun[] = [
  // Approval baseline: an accepted pair for every case.
  ...MODELED_CASES.flatMap((c) => [sampleRun(c.id, BASELINE, offset(c), impact(c)), sampleRun(c.id, BASELINE, offset(c) / 2, impact(c))]),
  // Calibration study at 1.1 s: a full pair for stationary 60 km/h at maximum mass,
  // and a single run for stationary 60 km/h in running order.
  sampleRun('stat-mm-60', B_STUDY, -0.5, 7, '2026-09-02'),
  sampleRun('stat-mm-60', B_STUDY, -1.1, 8, '2026-09-02'),
  sampleRun('stat-ro-60', B_STUDY, -0.8, 6, '2026-09-03'),
];

/** Raise this when the bundled assumptions change; saved assessments then show as out of date. */
export const SAMPLE_ASSUMPTIONS_VERSION = 'sample-2';

export const SAMPLE_ASSUMPTIONS: Assumption[] = [
  {
    id: 'EQ-1',
    parameter: 'aeb.ttc_brake_s',
    lo: 1.0,
    hi: 1.2,
    // The sensitivity study did not cover stationary 60 km/h in running order.
    caseIds: ['stat-mm-20', 'stat-mm-40', 'stat-mm-60', 'stat-ro-20', 'stat-ro-42'],
    baseline: { 'aeb.warn_lead_s': 2.0, 'aeb.max_speed_kph': 60 },
    baselineComponents: { 'aeb-ctrl': '4.1.0' },
    basis: 'Calibration sensitivity study CS-14 (sample): stationary-target results unchanged across 1.0–1.2 s.',
    reviewer: 'Validation lead (sample)',
    approvedAt: '2026-08-20',
  },
  {
    id: 'EQ-2',
    parameter: 'aeb.warn_lead_s',
    lo: 1.8,
    hi: 2.4,
    caseIds: MODELED_CASES.map((c) => c.id),
    baseline: { 'aeb.ttc_brake_s': 1.2, 'aeb.max_speed_kph': 60 },
    baselineComponents: { 'aeb-ctrl': '4.1.0' },
    basis: 'Warning timing study CS-17 (sample): the warning still came at least 0.8 s before braking, which did not move, across 1.8–2.4 s.',
    reviewer: 'Validation lead (sample)',
    approvedAt: '2026-09-11',
  },
];

export interface SampleUpdate {
  id: string;
  summary: string;
  fromBuildId: string;
  /** The current revision's change from the from-build. */
  change: BuildChange;
  /** Earlier revisions, oldest first, loaded before the current one. */
  history?: BuildChange[];
}

export const SAMPLE_UPDATES: SampleUpdate[] = [
  {
    id: 'U-101',
    summary: 'Infotainment theme and media app update',
    fromBuildId: BASELINE.id,
    change: { parameters: { 'ivi.theme': 'light' }, components: { 'ivi-app': '9.1.0' } },
  },
  {
    id: 'U-102',
    summary: 'AEB brake threshold change',
    fromBuildId: BASELINE.id,
    change: { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} },
    // Revision 1 proposed 1.15 s; the calibration study moved it to 1.1 s.
    history: [{ parameters: { 'aeb.ttc_brake_s': 1.15 }, components: {} }],
  },
];

export const SAMPLE = {
  approval: SAMPLE_APPROVAL,
  parameters: SAMPLE_PARAMETERS,
  components: SAMPLE_COMPONENTS,
  builds: SAMPLE_BUILDS,
  runs: SAMPLE_RUNS,
  assumptions: SAMPLE_ASSUMPTIONS,
  updates: SAMPLE_UPDATES,
};

/** Evidence Warrant stored beside the bundled sample: revision builds, imported runs and resolutions. */
export interface StoredEvidence {
  builds: Build[];
  runs: TestRun[];
  resolutions: Resolution[];
}

const NO_STORED_EVIDENCE: StoredEvidence = { builds: [], runs: [], resolutions: [] };

/** Assumptions expire and can be withdrawn, so an evaluation uses the current date. */
const today = () => new Date().toISOString().slice(0, 10);

function evidenceFor(target: Build, stored: StoredEvidence): EvaluateInput['evidence'] {
  const builds = new Map<string, Build>();
  for (const b of [...SAMPLE_BUILDS, ...stored.builds, target]) builds.set(b.id, b);
  return {
    builds: [...builds.values()],
    runs: [...SAMPLE_RUNS, ...stored.runs],
    reports: [],
    assumptions: SAMPLE_ASSUMPTIONS,
    resolutions: stored.resolutions,
  };
}

/** Engine input for a sample update, optionally with edited parameter values. */
export function sampleInput(
  updateId: string,
  parameterEdits: Record<string, ParamValue> = {},
  stored: StoredEvidence = NO_STORED_EVIDENCE,
): EvaluateInput {
  const update = SAMPLE_UPDATES.find((u) => u.id === updateId);
  if (!update) throw new Error(`Unknown sample update ${updateId}`);
  const from = SAMPLE_BUILDS.find((b) => b.id === update.fromBuildId);
  if (!from) throw new Error(`Unknown build ${update.fromBuildId}`);
  const change: BuildChange = {
    parameters: { ...update.change.parameters, ...parameterEdits },
    components: update.change.components,
  };
  const to = applyChange(from, change, `${updateId}-target`, 1000);
  return {
    approval: SAMPLE_APPROVAL,
    parameters: SAMPLE_PARAMETERS,
    components: SAMPLE_COMPONENTS,
    revision: { updateId, revision: 1, fromBuild: from, toBuild: to },
    evidence: evidenceFor(to, stored),
    access: { appCannotRead: new Set(), viewerCannotRead: new Set() },
    asOf: today(),
  };
}

/** A stored revision's target build, as the engine needs it. */
export interface RevisionBuild {
  revision: number;
  buildId: string;
  buildSeq: number;
  parameters: Record<string, ParamValue>;
  components: Record<string, string>;
}

/** Engine input for a stored revision of an update, optionally with draft edits on top. */
export function revisionInput(
  updateId: string,
  stored: RevisionBuild,
  draftEdits: Record<string, ParamValue> = {},
  storedEvidence: StoredEvidence = NO_STORED_EVIDENCE,
): EvaluateInput {
  const from = BASELINE;
  const isDraft = Object.keys(draftEdits).length > 0;
  const to: Build = {
    id: isDraft ? `${stored.buildId}-draft` : stored.buildId,
    seq: stored.buildSeq,
    lineage: from.lineage,
    rxswin: from.rxswin,
    parameters: { ...stored.parameters, ...draftEdits },
    components: { ...stored.components },
  };
  return {
    approval: SAMPLE_APPROVAL,
    parameters: SAMPLE_PARAMETERS,
    components: SAMPLE_COMPONENTS,
    revision: { updateId, revision: stored.revision, fromBuild: from, toBuild: to },
    evidence: evidenceFor(to, storedEvidence),
    access: { appCannotRead: new Set(), viewerCannotRead: new Set() },
    asOf: today(),
  };
}
