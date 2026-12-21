// UN Regulation No. 152, 02 series, Supplement 3, as published in OJ L 2024/2497.
// Every performance test of paragraphs 6.4 to 6.7 is modeled, for passenger cars (M1)
// and vans (N1). Speeds, tolerances, test conditions, impact-speed tables and the
// two-run rule were checked against that text on 19 December 2026. Later supplements
// are not modeled.
//
// UN Regulation No. 131 asks the same of trucks and buses, with other speeds and limits
// (r131.ts). The vehicle category of a test says which of the two it belongs to; the
// evidence rule is one for both.

import { HEAVY_CAR, HEAVY_PEDESTRIAN, HEAVY_PROCEDURES } from './r131';
import type { Approval, CheckId, HeavyClass, LoadState, RegulationName, Scenario, SpeedSpec, TestCase, TestGroup, VehicleCategory } from './types';

export interface Regulation extends Pick<Approval, 'series' | 'supplement' | 'sourceRef'> {
  name: RegulationName;
  /** Without "UN", for a reference inside a sentence. */
  short: string;
  groups: TestGroup[];
  /** Paragraphs with the same content, numbered differently. */
  twoRuns: string;
  share: string;
  cause: string;
  /** Where the regulation lets the pedestrian group have more runs while it has fewer than ten. */
  moreRuns?: string;
  /** Least braking demand, m/s². */
  brakingDemand: string;
  /** Speeds between which the system must react to a car. */
  activeForCars: string;
  /** Where the regulation asks to show that the vehicle does not brake without need. */
  falseReactions: string;
}

export const REGULATIONS: Record<RegulationName, Regulation> = {
  'UN R152': {
    name: 'UN R152',
    short: 'R152',
    series: '02',
    supplement: 3,
    sourceRef: 'OJ L 2024/2497',
    groups: ['car', 'pedestrian', 'bicycle'],
    twoRuns: '6.10',
    share: '6.10.1',
    cause: '6.10.2',
    brakingDemand: '5.0',
    activeForCars: '10–60 km/h',
    falseReactions: '5.1.6 and Annex 3',
  },
  'UN R131': {
    name: 'UN R131',
    short: 'R131',
    series: '02',
    supplement: 1,
    sourceRef: 'OJ L 2025/1329',
    groups: ['car', 'pedestrian'],
    twoRuns: '6.9',
    share: '6.9.1',
    cause: '6.9.2',
    moreRuns: 'footnote to 6.9.1 b',
    brakingDemand: '4',
    activeForCars: '10 km/h to the highest speed of the vehicle',
    falseReactions: '5.1.6, 6.10 and Annex 3',
  },
};

const isHeavy = (category: VehicleCategory): category is HeavyClass => category !== 'M1' && category !== 'N1';

export const regulationOf = (category: VehicleCategory): Regulation => REGULATIONS[isHeavy(category) ? 'UN R131' : 'UN R152'];

/** The edition behind the tests, in one line. */
export const sourceOf = (r: Regulation): string => `${r.name}, ${r.series} series, Supplement ${r.supplement} (${r.sourceRef})`;

export const ALL_CHECKS: CheckId[] = [
  'impact-speed',
  'warning-timing',
  'warning-modes',
  'braking-demand',
  'activation',
];

export const ALL_GROUPS: TestGroup[] = ['car', 'pedestrian', 'bicycle'];

const GROUP: Record<Scenario, TestGroup> = {
  'stationary-car': 'car',
  'moving-car': 'car',
  'crossing-pedestrian': 'pedestrian',
  'crossing-bicycle': 'bicycle',
};

export const groupOfCase = (c: Pick<TestCase, 'scenario'>): TestGroup => GROUP[c.scenario];

type LightCategory = Exclude<VehicleCategory, HeavyClass>;

interface Procedure {
  scenario: Scenario;
  prefix: string;
  target: SpeedSpec | null;
  paragraphs: string[];
  /** Subject speeds at maximum mass and in running order, from the tables in 6.4 to 6.7. */
  speeds: Record<LightCategory, Record<LoadState, number[]>>;
}

const PROCEDURES: Procedure[] = [
  {
    scenario: 'stationary-car',
    prefix: 'stat',
    target: null,
    paragraphs: ['5.2.1', '5.2.1.4', '6.4', '6.10'],
    speeds: {
      M1: { 'max-mass': [20, 40, 60], 'running-order': [20, 42, 60] },
      N1: { 'max-mass': [20, 38, 60], 'running-order': [20, 42, 60] },
    },
  },
  {
    scenario: 'moving-car',
    prefix: 'mov',
    target: { nominal: 20, plus: 0, minus: 2 },
    paragraphs: ['5.2.1', '5.2.1.4', '6.5', '6.10'],
    speeds: {
      M1: { 'max-mass': [30, 60], 'running-order': [30, 60] },
      N1: { 'max-mass': [30, 58], 'running-order': [30, 60] },
    },
  },
  {
    scenario: 'crossing-pedestrian',
    prefix: 'ped',
    target: { nominal: 5, plus: 0.2, minus: 0.2 },
    paragraphs: ['5.2.2', '5.2.2.4', '6.6', '6.10'],
    speeds: {
      M1: { 'max-mass': [20, 40, 60], 'running-order': [20, 42, 60] },
      N1: { 'max-mass': [20, 38, 60], 'running-order': [20, 42, 60] },
    },
  },
  {
    scenario: 'crossing-bicycle',
    prefix: 'bike',
    target: { nominal: 15, plus: 0, minus: 1 },
    paragraphs: ['5.2.3', '5.2.3.4', '6.7', '6.10'],
    speeds: {
      M1: { 'max-mass': [20, 38, 60], 'running-order': [20, 40, 60] },
      N1: { 'max-mass': [20, 36, 60], 'running-order': [20, 40, 60] },
    },
  },
];

/** The lowest speed of each table has a tolerance of +2/-0 km/h, every other speed +0/-2. */
const subjectSpeed = (nominal: number, lowest: boolean): SpeedSpec =>
  lowest ? { nominal, plus: 2, minus: 0 } : { nominal, plus: 0, minus: 2 };

const LOAD_PREFIX: Record<LoadState, string> = { 'max-mass': 'mm', 'running-order': 'ro' };

export interface HeavyOptions {
  /** The highest speed the vehicle can go, km/h. */
  maxSpeed?: number;
  /** Whether the Technical Service also tested with the driver only, which R131 leaves to it (6.2.1 b). */
  runningOrder?: boolean;
}

/** The highest vehicle speed UN R131 can ask for, 98 km/h, for a vehicle without a given one. */
const NO_LIMIT = 100;

function heavyCases(category: HeavyClass, groups: readonly TestGroup[], { maxSpeed = NO_LIMIT, runningOrder = false }: HeavyOptions): TestCase[] {
  const loads: LoadState[] = runningOrder ? ['max-mass', 'running-order'] : ['max-mass'];
  return HEAVY_PROCEDURES.filter((p) => groups.includes(GROUP[p.scenario])).flatMap((p) => {
    const hi = Math.min(p.hi ?? maxSpeed, maxSpeed);
    // No test is faster than the vehicle can go, so two of them can become one.
    const speeds = [...new Set(p.speeds[category].map((v) => Math.min(v, hi)))];
    return loads.flatMap((load) =>
      speeds.map((nominal): TestCase => ({
        id: `r131-${p.prefix}-${LOAD_PREFIX[load]}-${nominal}`,
        category,
        scenario: p.scenario,
        load,
        subjectSpeed: { nominal, plus: Math.min(p.plus, hi - nominal), minus: Math.min(p.minus, nominal - p.lo) },
        targetSpeed: p.target ? { ...p.target } : null,
        paragraphs: [...p.paragraphs],
        checks: [...ALL_CHECKS],
      })),
    );
  });
}

/** The cases of one vehicle category, in the order of its regulation. */
export function casesFor(category: VehicleCategory, groups: readonly TestGroup[], heavy: HeavyOptions = {}): TestCase[] {
  if (isHeavy(category)) return heavyCases(category, groups, heavy);
  return PROCEDURES.filter((p) => groups.includes(GROUP[p.scenario])).flatMap((p) =>
    (['max-mass', 'running-order'] as const).flatMap((load) =>
      p.speeds[category][load].map((nominal, i): TestCase => ({
        id: `${category === 'N1' ? 'n1-' : ''}${p.prefix}-${LOAD_PREFIX[load]}-${nominal}`,
        category,
        scenario: p.scenario,
        load,
        subjectSpeed: subjectSpeed(nominal, i === 0),
        targetSpeed: p.target ? { ...p.target } : null,
        paragraphs: [...p.paragraphs],
        checks: [...ALL_CHECKS],
      })),
    ),
  );
}

/** Every case of UN R152. Those of UN R131 depend on the vehicle. */
export const ALL_CASES: TestCase[] = [...casesFor('M1', ALL_GROUPS), ...casesFor('N1', ALL_GROUPS)];

const R152_IDS = new Set(ALL_CASES.map((c) => c.id));
/** Whether an id can name a test at all. The approval says which ones it has. */
export const isCaseId = (id: string): boolean => R152_IDS.has(id) || /^r131-(stat|mov|ped)-(mm|ro)-\d{2,3}$/.test(id);

/** The ten passenger-car, car-to-car cases of the sample approval. */
export const MODELED_CASES: TestCase[] = casesFor('M1', ['car']);

/** Test conditions that depend on the target: paragraphs 6.1.5 and 6.4 to 6.7 of R152, 6.4 to 6.6 of R131. */
export function conditionsFor(c: Pick<TestCase, 'scenario' | 'category'>): { maxOffsetM: number; aboveLux: number } {
  if (groupOfCase(c) === 'car') return { maxOffsetM: 0.2, aboveLux: 1000 };
  // R131 measures the way to the point of impact; where the target meets the front is not recorded.
  return isHeavy(c.category) ? { maxOffsetM: 0.2, aboveLux: 2000 } : { maxOffsetM: 0.1, aboveLux: 2000 };
}

/** Largest permitted share of failed runs within one group, in per cent (R152 6.10.1, R131 6.9.1). */
export const failedShareLimit = (group: TestGroup): number => (group === 'bicycle' ? 20 : 10);

type Row = readonly [speed: number, maxMass: number, runningOrder: number];

/** Cars and pedestrians share their limits (5.2.1.4 and 5.2.2.4). Speeds below the first row have a limit of 0. */
const CAR_OR_PEDESTRIAN: Record<LightCategory, readonly Row[]> = {
  M1: [[40, 0, 0], [42, 10, 0], [45, 15, 15], [50, 25, 25], [55, 30, 30], [60, 35, 35]],
  N1: [[38, 0, 0], [40, 10, 0], [42, 15, 0], [45, 20, 15], [50, 30, 25], [55, 35, 30], [60, 40, 35]],
};

const BICYCLE: Record<LightCategory, readonly Row[]> = {
  M1: [[38, 0, 0], [40, 10, 0], [45, 25, 25], [50, 30, 30], [55, 35, 35], [60, 40, 40]],
  N1: [[36, 0, 0], [38, 15, 0], [40, 25, 0], [45, 30, 25], [50, 35, 30], [55, 40, 35], [60, 45, 40]],
};

/**
 * Maximum permitted impact speed. The speed is the closing speed for a car target and
 * the subject speed for a crossing one. Between listed speeds the next higher row
 * applies. Returns null above the table.
 */
export function impactSpeedLimit(
  speed: number,
  load: LoadState,
  category: VehicleCategory = 'M1',
  group: TestGroup = 'car',
): number | null {
  if (isHeavy(category)) {
    // One limit for both loads.
    const table = (group === 'pedestrian' ? HEAVY_PEDESTRIAN : HEAVY_CAR)[category];
    return table.find(([listed]) => listed >= speed)?.[1] ?? null;
  }
  const row = (group === 'bicycle' ? BICYCLE : CAR_OR_PEDESTRIAN)[category].find(([listed]) => listed >= speed);
  if (!row) return null;
  return load === 'max-mass' ? row[1] : row[2];
}

/** Closing speed between subject and target, km/h. A null or zero target speed is stationary. */
export function closingSpeed(subject: number, target: number | null): number {
  return subject - (target ?? 0);
}

/** The limit for a case at the speeds actually driven. */
export function limitFor(c: TestCase, driven: { subjectSpeed: number; targetSpeed: number | null }): number | null {
  const group = groupOfCase(c);
  // A crossing target adds nothing along the direction of travel.
  const speed = group === 'car' ? closingSpeed(driven.subjectSpeed, driven.targetSpeed) : driven.subjectSpeed;
  return impactSpeedLimit(speed, c.load, c.category, group);
}

export const SCENARIO_LABEL: Record<Scenario, string> = {
  'stationary-car': 'Stationary car',
  'moving-car': 'Moving car',
  'crossing-pedestrian': 'Crossing pedestrian',
  'crossing-bicycle': 'Crossing bicycle',
};

export const GROUP_LABEL: Record<TestGroup, string> = { car: 'car-to-car', pedestrian: 'pedestrian', bicycle: 'bicycle' };

export function caseLabel(c: TestCase): string {
  const target = SCENARIO_LABEL[c.scenario];
  const load = c.load === 'max-mass' ? 'fully loaded' : 'driver only';
  const name = `${target}, ${c.subjectSpeed.nominal} km/h, ${load}`;
  const vehicle = isHeavy(c.category) ? 'Heavy vehicle' : c.category === 'N1' ? 'Van' : null;
  return vehicle ? `${vehicle}: ${name[0]!.toLowerCase()}${name.slice(1)}` : name;
}
