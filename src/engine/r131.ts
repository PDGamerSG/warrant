// UN Regulation No. 131, 02 series, Supplement 1, as published in OJ L 2025/1329: the
// performance tests for trucks and buses. Speeds, tolerances and both impact tables were
// checked against that text on 21 December 2026. Supplements 2 to 4 change none of them.
//
// One difference: for the moving target (6.5) the Official Journal prints +/- 2 km/h, the UN
// text ECE/TRANS/WP.29/2022/76 says +0/-2. Only the UN text has legal effect, and only it
// keeps the relative speed within its own tolerance, so it is used here.

import type { HeavyClass, Scenario, SpeedSpec } from './types';

export interface HeavyProcedure {
  scenario: Scenario;
  prefix: string;
  target: SpeedSpec | null;
  paragraphs: string[];
  /** Tolerance of the subject speed, before it is cut to the range. */
  plus: number;
  minus: number;
  /** The range the test must stay in, km/h. Without `hi` it ends at the highest speed of the vehicle. */
  lo: number;
  hi?: number;
  /** 20 km/h, the highest speed that must end without impact, and 8 km/h more: (a), (b) and (c)(i). */
  speeds: Record<HeavyClass, number[]>;
}

export const HEAVY_PROCEDURES: HeavyProcedure[] = [
  {
    scenario: 'stationary-car',
    prefix: 'stat',
    target: null,
    paragraphs: ['5.2.1', '5.2.1.4', '6.4', '6.9'],
    plus: 2,
    minus: 2,
    lo: 10,
    speeds: { 'light-derived': [20, 50, 58], 'light-other': [20, 70, 78], 'light-hydraulic': [20, 35, 43], heavy: [20, 70, 78] },
  },
  {
    // The text gives relative speeds. The target drives at 20 km/h, so the vehicle is 20 km/h faster.
    scenario: 'moving-car',
    prefix: 'mov',
    target: { nominal: 20, plus: 0, minus: 2 },
    paragraphs: ['5.2.1', '5.2.1.4', '6.5', '6.9'],
    plus: 0,
    minus: 2,
    lo: 10,
    speeds: { 'light-derived': [40, 70, 78], 'light-other': [40, 90, 98], 'light-hydraulic': [40, 55, 63], heavy: [40, 90, 98] },
  },
  {
    // Where the highest speed without impact is 20 km/h as well, (a) and (b) are one test.
    scenario: 'crossing-pedestrian',
    prefix: 'ped',
    target: { nominal: 5, plus: 0, minus: 0.4 },
    paragraphs: ['5.2.2', '5.2.2.4', '6.6', '6.9'],
    plus: 2,
    minus: 2,
    lo: 20,
    hi: 60,
    speeds: { 'light-derived': [20, 26, 34], 'light-other': [20, 28], 'light-hydraulic': [20, 28], heavy: [20, 28] },
  },
];

type Limits = Record<HeavyClass, ReadonlyArray<readonly [speed: number, limit: number]>>;

/** Table 1, 5.2.1.4: highest relative impact speed for a relative speed, standing and moving targets. */
export const HEAVY_CAR: Limits = {
  'light-derived': [[50, 0], [60, 25], [70, 37], [80, 49], [90, 60], [100, 71]],
  'light-other': [[70, 0], [80, 28], [90, 42], [100, 54]],
  'light-hydraulic': [[35, 0], [40, 15], [50, 28], [60, 40], [70, 50], [80, 61], [90, 71], [100, 82]],
  heavy: [[70, 0], [80, 28], [90, 42], [100, 54]],
};

/** Table 2, 5.2.2.4: highest impact speed for the vehicle's own speed. */
export const HEAVY_PEDESTRIAN: Limits = {
  'light-derived': [[26, 0], [30, 11], [40, 24], [50, 35], [60, 46]],
  'light-other': [[20, 0], [26, 13], [30, 18], [40, 29], [50, 39], [60, 49]],
  'light-hydraulic': [[20, 0], [26, 13], [30, 18], [40, 29], [50, 39], [60, 49]],
  heavy: [[20, 0], [26, 13], [30, 18], [40, 29], [50, 39], [60, 49]],
};
