// UN Regulation No. 152, 02 series, Supplement 3, as published in OJ L 2024/2497.
// Every performance test of paragraphs 6.4 to 6.7 is modeled, for passenger cars (M1)
// and vans (N1). Speeds, tolerances, test conditions, impact-speed tables and the
// two-run rule were checked against that text on 19 December 2026. Later supplements
// are not modeled.

import type { CheckId, LoadState, Scenario, SpeedSpec, TestCase, TestGroup, VehicleCategory } from './types';

export const R152_SOURCE = 'UN R152, 02 series, Supplement 3 (OJ L 2024/2497)';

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

interface Procedure {
  scenario: Scenario;
  prefix: string;
  target: SpeedSpec | null;
  paragraphs: string[];
  /** Subject speeds at maximum mass and in running order, from the tables in 6.4 to 6.7. */
  speeds: Record<VehicleCategory, Record<LoadState, number[]>>;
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

/** The cases of one vehicle category, in the order of the regulation. */
export function casesFor(category: VehicleCategory, groups: readonly TestGroup[]): TestCase[] {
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

export const ALL_CASES: TestCase[] = [...casesFor('M1', ALL_GROUPS), ...casesFor('N1', ALL_GROUPS)];

/** The ten passenger-car, car-to-car cases of the sample approval. */
export const MODELED_CASES: TestCase[] = casesFor('M1', ['car']);

/** Test conditions that depend on the target: paragraphs 6.1.5 and 6.4 to 6.7. */
export function conditionsFor(c: Pick<TestCase, 'scenario'>): { maxOffsetM: number; aboveLux: number } {
  return groupOfCase(c) === 'car' ? { maxOffsetM: 0.2, aboveLux: 1000 } : { maxOffsetM: 0.1, aboveLux: 2000 };
}

/** Largest permitted share of failed runs within one group, in per cent (6.10.1). */
export const failedShareLimit = (group: TestGroup): number => (group === 'bicycle' ? 20 : 10);

type Row = readonly [speed: number, maxMass: number, runningOrder: number];

/** Cars and pedestrians share their limits (5.2.1.4 and 5.2.2.4). Speeds below the first row have a limit of 0. */
const CAR_OR_PEDESTRIAN: Record<VehicleCategory, readonly Row[]> = {
  M1: [[40, 0, 0], [42, 10, 0], [45, 15, 15], [50, 25, 25], [55, 30, 30], [60, 35, 35]],
  N1: [[38, 0, 0], [40, 10, 0], [42, 15, 0], [45, 20, 15], [50, 30, 25], [55, 35, 30], [60, 40, 35]],
};

const BICYCLE: Record<VehicleCategory, readonly Row[]> = {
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
  const load = c.load === 'max-mass' ? 'maximum mass' : 'running order';
  const name = `${target}, ${c.subjectSpeed.nominal} km/h, ${load}`;
  return c.category === 'N1' ? `Van: ${name[0]!.toLowerCase()}${name.slice(1)}` : name;
}
