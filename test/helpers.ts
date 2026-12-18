import { MODELED_CASES } from '../src/engine/regulation';
import type {
  AccessView,
  Approval,
  Assumption,
  Build,
  CheckId,
  ComponentDef,
  EvidenceSet,
  MeasuredSetup,
  ParameterDef,
  ParamValue,
  TestRun,
  UpdateRevision,
} from '../src/engine/types';
import type { EvaluateInput } from '../src/engine/evaluate';

export const APPROVAL: Approval = {
  id: 'APP-1',
  name: 'Fictional M1 AEBS approval',
  regulation: 'UN R152',
  series: '02',
  supplement: 3,
  sourceRef: 'OJ L 2024/2497',
  vehicleVariant: 'V1',
  testPlanRevision: 'TP-3',
  baselineLineage: 'main',
  rxswin: 'R152-AEB-0001',
  cases: MODELED_CASES,
};

export const PARAMETERS: ParameterDef[] = [
  { key: 'aeb.ttc_brake_s', label: 'aeb.ttc_brake_s', unit: 's', influences: ['aeb'] },
  { key: 'aeb.warn_lead_s', label: 'aeb.warn_lead_s', unit: 's', influences: ['aeb'] },
  { key: 'aeb.max_speed_kph', label: 'aeb.max_speed_kph', unit: 'km/h', influences: ['aeb'], boundsActivation: true },
  { key: 'ivi.theme', label: 'ivi.theme', unit: '', influences: ['infotainment'] },
  { key: 'misc.untagged', label: 'misc.untagged', unit: '', influences: null },
];

export const COMPONENTS: ComponentDef[] = [
  { key: 'aeb-ctrl', label: 'aeb-ctrl', influences: ['aeb'] },
  { key: 'ivi-app', label: 'ivi-app', influences: ['infotainment'] },
];

export const BASE_PARAMS: Record<string, ParamValue> = {
  'aeb.ttc_brake_s': 1.2,
  'aeb.warn_lead_s': 2.0,
  'aeb.max_speed_kph': 60,
  'ivi.theme': 'dark',
  'misc.untagged': 1,
};

export const BASE_COMPONENTS: Record<string, string> = { 'aeb-ctrl': '4.1.0', 'ivi-app': '9.0.0' };

let seq = 0;
export function build(id: string, params: Partial<Record<string, ParamValue>> = {}, components: Partial<Record<string, string>> = {}, lineage = 'main'): Build {
  seq += 1;
  return {
    id,
    seq,
    lineage,
    rxswin: `RX-${id}`,
    parameters: { ...BASE_PARAMS, ...params } as Record<string, ParamValue>,
    components: { ...BASE_COMPONENTS, ...components } as Record<string, string>,
  };
}

const ALL: CheckId[] = ['impact-speed', 'warning-timing', 'warning-modes', 'braking-demand', 'activation'];

export interface RunOptions {
  caseId?: string;
  failing?: CheckId[];
  impactSpeed?: number;
  setup?: Partial<MeasuredSetup>;
  variant?: string;
  testPlan?: string;
  ref?: string;
}

/** A run of a case on a build, inside the test conditions and passing every check unless told otherwise. */
export function run(id: string, on: Build, opts: RunOptions = {}): TestRun {
  const caseId = opts.caseId ?? 'stat-mm-40';
  const c = MODELED_CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`unknown case ${caseId}`);
  const failing = new Set(opts.failing ?? []);
  return {
    id,
    caseId,
    buildId: on.id,
    vehicleVariant: opts.variant ?? 'V1',
    testPlanRevision: opts.testPlan ?? 'TP-3',
    parameterSnapshot: { ...on.parameters },
    componentSnapshot: { ...on.components },
    setup: {
      subjectSpeed: c.subjectSpeed.nominal,
      targetSpeed: c.targetSpeed ? c.targetSpeed.nominal : null,
      load: c.load,
      lateralOffsetM: 0.05,
      straightApproachS: 3,
      ttcAtFunctionalStartS: 4.5,
      surface: 'dry',
      slopePercent: 0.5,
      ambientC: 18,
      lightLux: 20000,
      fuelPercent: 80,
      ...opts.setup,
    },
    impactSpeed: opts.impactSpeed ?? 0,
    checks: ALL.map((check) => ({ check, passed: !failing.has(check) })),
    date: '2026-06-01',
    source: { ref: opts.ref ?? `LAB-${id}` },
  };
}

export function assumption(id: string, overrides: Partial<Assumption> = {}): Assumption {
  return {
    id,
    parameter: 'aeb.ttc_brake_s',
    lo: 1.0,
    hi: 1.2,
    caseIds: ['stat-mm-20', 'stat-mm-40', 'stat-mm-60', 'stat-ro-20', 'stat-ro-42', 'stat-ro-60'],
    baseline: { 'aeb.warn_lead_s': 2.0, 'aeb.max_speed_kph': 60, 'misc.untagged': 1 },
    baselineComponents: { 'aeb-ctrl': '4.1.0' },
    basis: 'Sensitivity study SS-7',
    reviewer: 'Validation lead',
    approvedAt: '2026-05-01',
    ...overrides,
  };
}

export function evidence(parts: Partial<EvidenceSet>): EvidenceSet {
  return { builds: [], runs: [], reports: [], assumptions: [], resolutions: [], ...parts };
}

export const NO_RESTRICTIONS: AccessView = { appCannotRead: new Set(), viewerCannotRead: new Set() };

export function input(from: Build, to: Build, ev: EvidenceSet, access: AccessView = NO_RESTRICTIONS): EvaluateInput {
  const revision: UpdateRevision = { updateId: 'U-102', revision: 1, fromBuild: from, toBuild: to };
  const builds = [from, to, ...ev.builds.filter((b) => b.id !== from.id && b.id !== to.id)];
  return {
    approval: APPROVAL,
    parameters: PARAMETERS,
    components: COMPONENTS,
    revision,
    evidence: { ...ev, builds },
    access,
    asOf: '2026-12-01',
  };
}
