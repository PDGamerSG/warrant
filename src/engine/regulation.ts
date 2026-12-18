// UN Regulation No. 152, 02 series, Supplement 3, as published in OJ L 2024/2497.
// Only the M1 car-to-car procedures are modeled (paragraphs 6.4 and 6.5).
// Speeds, tolerances, test conditions, the impact-speed table and the two-run rule were
// checked against that text on 19 December 2026. Later supplements are not modeled.

import type { CheckId, LoadState, SpeedSpec, TestCase } from './types';

export const R152_SOURCE = 'UN R152, 02 series, Supplement 3 (OJ L 2024/2497)';

export const ALL_CHECKS: CheckId[] = [
  'impact-speed',
  'warning-timing',
  'warning-modes',
  'braking-demand',
  'activation',
];

const low = (nominal: number): SpeedSpec => ({ nominal, plus: 2, minus: 0 });
const high = (nominal: number): SpeedSpec => ({ nominal, plus: 0, minus: 2 });
const MOVING_TARGET: SpeedSpec = { nominal: 20, plus: 0, minus: 2 };

const stationary = (id: string, load: LoadState, speed: SpeedSpec): TestCase => ({
  id,
  scenario: 'stationary-car',
  load,
  subjectSpeed: speed,
  targetSpeed: null,
  paragraphs: ['5.2.1', '5.2.1.4', '6.4', '6.10'],
  checks: [...ALL_CHECKS],
});

const moving = (id: string, load: LoadState, speed: SpeedSpec): TestCase => ({
  id,
  scenario: 'moving-car',
  load,
  subjectSpeed: speed,
  targetSpeed: { ...MOVING_TARGET },
  paragraphs: ['5.2.1', '5.2.1.4', '6.5', '6.10'],
  checks: [...ALL_CHECKS],
});

export const MODELED_CASES: TestCase[] = [
  stationary('stat-mm-20', 'max-mass', low(20)),
  stationary('stat-mm-40', 'max-mass', high(40)),
  stationary('stat-mm-60', 'max-mass', high(60)),
  stationary('stat-ro-20', 'running-order', low(20)),
  stationary('stat-ro-42', 'running-order', high(42)),
  stationary('stat-ro-60', 'running-order', high(60)),
  moving('mov-mm-30', 'max-mass', low(30)),
  moving('mov-mm-60', 'max-mass', high(60)),
  moving('mov-ro-30', 'running-order', low(30)),
  moving('mov-ro-60', 'running-order', high(60)),
];

/** Rows of the 5.2.1.4 table: closing speed, limit at maximum mass, limit in running order (km/h). */
const IMPACT_LIMITS: ReadonlyArray<readonly [number, number, number]> = [
  [10, 0, 0],
  [15, 0, 0],
  [20, 0, 0],
  [25, 0, 0],
  [30, 0, 0],
  [35, 0, 0],
  [40, 0, 0],
  [42, 10, 0],
  [45, 15, 15],
  [50, 25, 25],
  [55, 30, 30],
  [60, 35, 35],
];

/**
 * Maximum permitted relative impact speed for an actual closing speed.
 * Between listed speeds the next higher row applies. Returns null above the table.
 */
export function impactSpeedLimit(closing: number, load: LoadState): number | null {
  const row = IMPACT_LIMITS.find(([speed]) => speed >= closing);
  if (!row) return null;
  return load === 'max-mass' ? row[1] : row[2];
}

/** Closing speed between subject and target, km/h. A null or zero target speed is stationary. */
export function closingSpeed(subjectSpeed: number, targetSpeed: number | null): number {
  return subjectSpeed - (targetSpeed ?? 0);
}

export function caseLabel(c: TestCase): string {
  const target = c.scenario === 'stationary-car' ? 'Stationary car' : 'Moving car';
  const load = c.load === 'max-mass' ? 'maximum mass' : 'running order';
  return `${target}, ${c.subjectSpeed.nominal} km/h, ${load}`;
}
