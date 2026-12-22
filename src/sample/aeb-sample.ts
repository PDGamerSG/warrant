// Fictional sample approval for demos and tests. Every test result here is
// invented and labelled SAMPLE; only the case matrix comes from UN R152.

import { NO_STORED_EVIDENCE, catalogInput, type Catalog, type CatalogParameter, type StoredEvidence } from '../approvals/catalog';
import type { EvaluateInput } from '../engine/evaluate';
import { MODELED_CASES } from '../engine/regulation';
import { applyChange, type BuildChange } from '../engine/revision';
import type {
  Approval,
  Assumption,
  Build,
  CheckId,
  ComponentDef,
  ParamValue,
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

export const SAMPLE_PARAMETERS: CatalogParameter[] = [
  {
    key: 'aeb.ttc_brake_s',
    label: 'Brake threshold',
    unit: 's',
    influences: ['aeb'],
    measuredAs: 'brake-start',
    tryable: { lo: 0.6, hi: 1.8, step: 0.05, meaning: 'seconds before impact at which emergency braking starts' },
  },
  {
    key: 'aeb.warn_lead_s',
    label: 'Warning lead time',
    unit: 's',
    influences: ['aeb'],
    measuredAs: 'warning',
    tryable: { lo: 1, hi: 3, step: 0.1, meaning: 'seconds before impact at which the driver is warned' },
  },
  {
    key: 'aeb.max_speed_kph',
    label: 'Highest active speed',
    unit: 'km/h',
    influences: ['aeb'],
    boundsActivation: true,
    tryable: { lo: 40, hi: 130, step: 5, meaning: 'speed up to which emergency braking is active' },
  },
  { key: 'ivi.theme', label: 'Display theme', unit: '', influences: ['infotainment'], declaration: { ...REVIEWED, basis: 'Interface review IR-31 (sample): not read by any braking function.' } },
];

export const SAMPLE_COMPONENTS: ComponentDef[] = [
  { key: 'aeb-ctrl', label: 'Braking controller', influences: ['aeb'], regulations: ['UN R13-H'] },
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
  sampleRun('stat-mm-60', B_STUDY, -0.5, 18, '2026-09-02'),
  sampleRun('stat-mm-60', B_STUDY, -1.1, 17, '2026-09-02'),
  sampleRun('stat-ro-60', B_STUDY, -0.8, 16, '2026-09-03'),
];

/** Raise this when the bundled assumptions change; saved assessments then show as out of date. */
export const SAMPLE_ASSUMPTIONS_VERSION = 'sample-3';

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
    // Braking at 1.2 s comes 0.8 s after a warning at 2.0 s, the least that UN R152 5.2.1.1 accepts for cars.
    lo: 2.0,
    hi: 2.4,
    caseIds: MODELED_CASES.map((c) => c.id),
    baseline: { 'aeb.ttc_brake_s': 1.2, 'aeb.max_speed_kph': 60 },
    baselineComponents: { 'aeb-ctrl': '4.1.0' },
    basis: 'Warning timing study CS-17 (sample): the warning still came at least 0.8 s before braking, which did not move, across 2.0–2.4 s.',
    reviewer: 'Validation lead (sample)',
    approvedAt: '2026-09-11',
  },
];

export interface SampleUpdate {
  id: string;
  summary: string;
  /** The current revision's change from the from-build. */
  change: BuildChange;
  /** Earlier revisions, oldest first, loaded before the current one. */
  history?: BuildChange[];
}

export const SAMPLE_UPDATES: SampleUpdate[] = [
  {
    id: 'U-101',
    summary: 'Infotainment theme and media app update',
    change: { parameters: { 'ivi.theme': 'light' }, components: { 'ivi-app': '9.1.0' } },
  },
  {
    id: 'U-102',
    summary: 'AEB brake threshold change',
    change: { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} },
    // Revision 1 proposed 1.15 s; the calibration study moved it to 1.1 s.
    history: [{ parameters: { 'aeb.ttc_brake_s': 1.15 }, components: {} }],
  },
];

export const SAMPLE_CATALOG: Catalog = {
  approval: SAMPLE_APPROVAL,
  parameters: SAMPLE_PARAMETERS,
  components: SAMPLE_COMPONENTS,
  baseline: BASELINE,
  builds: SAMPLE_BUILDS,
  runs: SAMPLE_RUNS,
  assumptions: SAMPLE_ASSUMPTIONS,
  version: SAMPLE_ASSUMPTIONS_VERSION,
};

/** Engine input for a sample update, optionally with edited parameter values. */
export function sampleInput(
  updateId: string,
  parameterEdits: Record<string, ParamValue> = {},
  stored: StoredEvidence = NO_STORED_EVIDENCE,
): EvaluateInput {
  const update = SAMPLE_UPDATES.find((u) => u.id === updateId);
  if (!update) throw new Error(`Unknown sample update ${updateId}`);
  const change: BuildChange = {
    parameters: { ...update.change.parameters, ...parameterEdits },
    components: update.change.components,
  };
  const to = applyChange(BASELINE, change, `${updateId}-target`, 1000);
  const revision = { revision: 1, buildId: to.id, buildSeq: to.seq, parameters: to.parameters, components: to.components };
  return catalogInput(SAMPLE_CATALOG, updateId, revision, {}, stored);
}
