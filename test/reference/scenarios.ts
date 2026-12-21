// Random but repeatable evaluation inputs. Values are drawn from small sets, so
// equal inputs, range edges and near misses come up often.

import { ALL_GROUPS, casesFor } from '../../src/engine/regulation';
import type { EvaluateInput } from '../../src/engine/evaluate';
import type { Assumption, Build, CheckId, RegulationName, TestRun, VersionStatement } from '../../src/engine/types';
import { APPROVAL, BASE_COMPONENTS, BASE_PARAMS, COMPONENTS, PARAMETERS } from '../helpers';

/** mulberry32: a small seeded generator. */
export function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!;
  const chance = (p: number) => next() < p;
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, pick, chance, int };
}

const CHECKS: CheckId[] = ['impact-speed', 'warning-timing', 'warning-modes', 'braking-demand', 'activation'];
const THRESHOLDS = [0.9, 1.0, 1.05, 1.1, 1.2, 1.25];

const IMPACTS = [0, 0, 0, 0, 10, 12, 15, 25, 35, 36, 40, 45];
const HEAVY_IMPACTS = [0, 0, 0, 0, 11, 13, 14, 15, 18, 19, 25, 26, 28, 29];

export function scenario(seed: number, regulation: RegulationName = 'UN R152'): EvaluateInput {
  const heavy = regulation === 'UN R131';
  const r = random(seed);
  const build = (id: string, seq: number): Build => ({
    id,
    seq,
    lineage: r.chance(0.9) ? 'main' : 'branch-b',
    rxswin: 'RX',
    parameters: {
      ...BASE_PARAMS,
      'aeb.ttc_brake_s': r.pick(THRESHOLDS),
      'aeb.warn_lead_s': r.chance(0.85) ? 2.0 : 2.2,
      'ivi.theme': r.pick(['dark', 'light']),
      'misc.untagged': r.chance(0.9) ? 1 : 2,
    },
    components: { ...BASE_COMPONENTS, 'aeb-ctrl': r.chance(0.9) ? '4.1.0' : '4.2.0', 'ivi-app': r.pick(['9.0.0', '9.1.0']) },
  });
  const builds = [build('B0', 1), build('B1', 2), build('B2', 3), build('B3', 4)];
  const matrix = heavy
    ? casesFor(r.pick(['light-derived', 'light-other', 'light-hydraulic', 'heavy'] as const), ALL_GROUPS, { maxSpeed: r.pick([75, 89, 100]), runningOrder: r.chance(0.5) })
    : casesFor(r.pick(['M1', 'N1'] as const), ALL_GROUPS);
  const cases = [r.pick(matrix), r.pick(matrix)];

  const run = (n: number): TestRun => {
    const c = r.pick(cases);
    const on = r.pick(builds);
    const s = c.subjectSpeed;
    return {
      id: `R${n}`,
      caseId: c.id,
      buildId: r.chance(0.97) ? on.id : 'B-unknown',
      vehicleVariant: r.chance(0.95) ? 'V1' : 'V2',
      testPlanRevision: r.chance(0.95) ? 'TP-3' : 'TP-2',
      parameterSnapshot: { ...on.parameters },
      componentSnapshot: { ...on.components },
      setup: {
        subjectSpeed: r.pick([s.nominal, s.nominal - s.minus, s.nominal + s.plus, s.nominal - 1, s.nominal + 1, s.nominal - 2.5]),
        targetSpeed: c.targetSpeed
          ? c.targetSpeed.nominal + r.pick([0, 0, -c.targetSpeed.minus, c.targetSpeed.plus, 1, -2.5])
          : r.pick([null, 0, null, null, 5]),
        load: r.chance(0.97) ? c.load : c.load === 'max-mass' ? 'running-order' : 'max-mass',
        lateralOffsetM: r.pick([0, 0.1, 0.2, -0.2, 0.05, 0.3]),
        straightApproachS: r.pick([2, 3, 3, 3, 1.9]),
        ttcAtFunctionalStartS: r.pick([4, 4.5, 4.5, 4.5, 3.9]),
        surface: r.chance(0.97) ? 'dry' : 'wet',
        slopePercent: r.pick([0, 1, -1, 0.5, 0.5, 1.2]),
        ambientC: r.pick([0, 20, 20, 45, 20, -1]),
        lightLux: r.pick([1001, 2000, 2001, 20000, 20000, 20000, 1000]),
        fuelPercent: r.pick([50, 80, 80, 80, 49]),
      },
      impactSpeed: r.pick(heavy ? HEAVY_IMPACTS : IMPACTS),
      checks: CHECKS.filter(() => r.chance(0.98)).map((check) => ({ check, passed: r.chance(0.95) })),
      date: r.pick(['2026-06-01', '2026-06-02', '2026-06-03']),
      source: { ref: `LAB-${n}` },
    };
  };
  const runs = Array.from({ length: r.int(0, 14) }, (_, i) => run(i + 1));

  // Most scenarios clean up the measured setup, so the rule's later steps are reached often.
  if (r.chance(0.75)) {
    for (const t of runs) {
      const c = matrix.find((x) => x.id === t.caseId)!;
      t.setup = {
        // Within its tolerance, a truck can be driven just above a row of its table.
        subjectSpeed: c.subjectSpeed.nominal + (heavy ? r.pick([0, -c.subjectSpeed.minus, c.subjectSpeed.plus]) : 0),
        targetSpeed: c.targetSpeed?.nominal ?? null,
        load: c.load,
        lateralOffsetM: 0.05,
        straightApproachS: 3,
        ttcAtFunctionalStartS: 4.5,
        surface: 'dry',
        slopePercent: 0.5,
        ambientC: 18,
        lightLux: 20000,
        fuelPercent: 80,
      };
      if (r.chance(heavy ? 0.6 : 0.85)) t.impactSpeed = 0;
    }
  }

  const assumption = (n: number): Assumption => {
    const [lo, hi] = r.pick([[1.0, 1.2], [0.9, 1.1], [1.1, 1.1], [1.05, 1.25]] as const);
    const onThreshold = r.chance(0.85);
    return {
      id: `EQ-${n}`,
      parameter: onThreshold ? 'aeb.ttc_brake_s' : 'aeb.warn_lead_s',
      lo: onThreshold ? lo : 2.0,
      hi: onThreshold ? hi : 2.2,
      caseIds: r.chance(0.8) ? cases.map((c) => c.id) : [r.pick(matrix).id],
      baseline: {
        ...(onThreshold ? { 'aeb.warn_lead_s': r.chance(0.9) ? 2.0 : 2.2 } : { 'aeb.ttc_brake_s': r.pick(THRESHOLDS) }),
        ...(r.chance(0.95) ? { 'aeb.max_speed_kph': 60 } : {}),
        ...(r.chance(0.97) ? { 'misc.untagged': 1 } : {}),
      },
      baselineComponents: r.chance(0.95) ? { 'aeb-ctrl': r.chance(0.95) ? '4.1.0' : '4.2.0' } : {},
      basis: 'random',
      reviewer: 'random',
      approvedAt: r.chance(0.95) ? '2026-01-01' : '2027-01-01',
      ...(r.chance(0.1) ? { expiresAt: r.pick(['2026-11-30', '2026-12-01', '2027-01-01']) } : {}),
      ...(r.chance(0.1) ? { withdrawnAt: r.pick(['2026-11-30', '2026-12-01', '2027-01-01']) } : {}),
    };
  };

  const some = () => r.pick([['aeb'], ['aeb'], ['aeb'], ['aeb.car'], ['aeb.pedestrian', 'aeb.bicycle'], null]);
  const refs = runs.map((t) => t.source.ref);
  const made: EvaluateInput = {
    approval: { ...APPROVAL, regulation, cases: matrix },
    // Now and then a value or a component is declared for some test groups only.
    parameters: PARAMETERS.map((p) => (p.key === 'aeb.warn_lead_s' ? { ...p, influences: some() } : p)),
    components: COMPONENTS.map((x) => (x.key === 'aeb-ctrl' ? { ...x, influences: some() } : x)),
    revision: { updateId: 'U', revision: 1, fromBuild: builds[0]!, toBuild: builds[3]! },
    evidence: {
      builds,
      runs,
      reports: [],
      assumptions: Array.from({ length: r.int(0, 3) }, (_, i) => assumption(i + 1)),
      resolutions: runs
        .filter((t) => r.chance(t.impactSpeed > 0 || t.checks.some((x) => !x.passed) ? 0.5 : 0.03))
        .map((t) => ({
          id: `res-${t.id}`,
          evidenceId: t.id,
          kind: r.chance(0.6) ? ('setup-fault' as const) : ('accepted-explanation' as const),
          technicalServiceRef: 'TS-1',
          note: 'random',
          reviewer: 'random',
          resolvedAt: '2026-06-02T00:00:00.000Z',
        })),
    },
    access: {
      appCannotRead: new Set(refs.filter(() => r.chance(0.01))),
      viewerCannotRead: new Set(refs.filter(() => r.chance(0.01))),
    },
    asOf: '2026-12-01',
  };
  // Drawn last, so that everything above stays the same for a seed.
  const statement = (n: number): VersionStatement => {
    const [from, to] = r.pick([['4.1.0', '4.2.0'], ['4.2.0', '4.1.0'], ['4.1.0', '4.1.5'], ['4.1.5', '4.2.0']] as const);
    return {
      kind: 'same-braking',
      id: `VS-${n}`,
      component: r.chance(0.85) ? 'aeb-ctrl' : 'ivi-app',
      from,
      to,
      basis: 'random',
      reviewer: 'random',
      approvedAt: r.chance(0.9) ? '2026-01-01' : '2027-01-01',
      ...(r.chance(0.15) ? { withdrawnAt: r.pick(['2026-11-30', '2026-12-01', '2027-01-01']) } : {}),
    };
  };
  made.evidence.statements = r.chance(0.5) ? Array.from({ length: r.int(1, 3) }, (_, i) => statement(i + 1)) : [];
  return made;
}
