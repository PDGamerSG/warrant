// The day at the test track: which runs to drive for an update, in an order that
// changes the load and the target as rarely as possible, and the sheet the lab fills in.

import type { EvaluateInput } from '../engine/evaluate';
import { GROUP_LABEL, caseLabel, conditionsFor, groupOfCase, limitFor } from '../engine/regulation';
import type { LoadState, Scenario, TestCase, UpdateResult } from '../engine/types';
import { RUN_COLUMNS } from '../evidence/run-row';
import { csvLine } from '../evidence/table';

export interface PlanItem {
  caseId: string;
  caseLabel: string;
  runs: number;
  /** The speeds the regulation accepts, such as "38 to 40 km/h". */
  subject: string;
  target: string;
  /** Highest impact speed a run may have at the nominal speeds, km/h. */
  limitKph: number;
  onHold: boolean;
}

export interface PlanBlock {
  load: LoadState;
  title: string;
  /** What stays the same for the whole block. */
  setup: string;
  runs: number;
  items: PlanItem[];
}

export interface TestPlan {
  runs: number;
  blocks: PlanBlock[];
  /** Rows to fill in, with a header, for "Add results". Empty when nothing has to be driven. */
  sheet: string;
}

const TARGETS: Scenario[] = ['stationary-car', 'moving-car', 'crossing-pedestrian', 'crossing-bicycle'];

/**
 * The order of targets for each load. The load changes once, and where both loads need a
 * common target, the first ends with it and the second starts with it. Nothing can do with
 * fewer changes of target.
 */
function trackOrder(open: readonly TestCase[]): Array<{ load: LoadState; targets: Scenario[] }> {
  const needed = (load: LoadState) => TARGETS.filter((t) => open.some((c) => c.load === load && c.scenario === t));
  const [light, heavy] = [needed('running-order'), needed('max-mass')];
  const shared = light.find((t) => heavy.includes(t));
  // Standing and moving cars stay together: both are the same test group.
  const fromShared = (targets: Scenario[]) => {
    if (!shared) return targets;
    const rank = (t: Scenario) => (t === shared ? 0 : groupOfCase({ scenario: t }) === groupOfCase({ scenario: shared }) ? 1 : 2);
    return [...targets].sort((a, b) => rank(a) - rank(b));
  };
  return [
    { load: 'running-order', targets: shared ? fromShared(light).reverse() : light },
    { load: 'max-mass', targets: fromShared(heavy) },
  ];
}

const span = (s: { nominal: number; plus: number; minus: number }) => `${s.nominal - s.minus} to ${s.nominal + s.plus} km/h`;

function targetText(c: TestCase): string {
  if (!c.targetSpeed) return 'standing car';
  const kind = { car: 'car driving ahead', pedestrian: 'child pedestrian crossing', bicycle: 'bicycle crossing' }[groupOfCase(c)];
  return `${kind} at ${span(c.targetSpeed)}`;
}

export function toTestPlan(result: UpdateResult, { approval, revision }: Pick<EvaluateInput, 'approval' | 'revision'>): TestPlan {
  const needed = new Map(result.cases.filter((c) => c.runsNeeded > 0).map((c) => [c.caseId, c]));
  const open = approval.cases.filter((c) => needed.has(c.id));
  const blocks = trackOrder(open).flatMap(({ load, targets }) =>
    [...new Set(targets.map((scenario) => groupOfCase({ scenario })))].flatMap((group): PlanBlock[] => {
      const items = open
        .filter((c) => c.load === load && groupOfCase(c) === group)
        .sort((a, b) => targets.indexOf(a.scenario) - targets.indexOf(b.scenario) || a.subjectSpeed.nominal - b.subjectSpeed.nominal)
        .map((c): PlanItem => {
          const nominal = { subjectSpeed: c.subjectSpeed.nominal, targetSpeed: c.targetSpeed?.nominal ?? null };
          return {
            caseId: c.id,
            caseLabel: caseLabel(c),
            runs: needed.get(c.id)!.runsNeeded,
            subject: span(c.subjectSpeed),
            target: targetText(c),
            limitKph: limitFor(c, nominal) ?? 0,
            onHold: needed.get(c.id)!.state === 'on-hold',
          };
        });
      if (items.length === 0) return [];
      const { maxOffsetM, aboveLux } = conditionsFor({ scenario: approval.cases.find((c) => c.id === items[0]!.caseId)!.scenario });
      return [
        {
          load,
          title: `${load === 'max-mass' ? 'Maximum mass' : 'Running order'}, ${GROUP_LABEL[group]} tests`,
          setup: `Offset at most ${maxOffsetM} m, light above ${aboveLux.toLocaleString('en-US')} lux, dry surface, 0 to 45 °C, at least 2 s straight approach and 4 s to collision at the start.`,
          runs: items.reduce((n, i) => n + i.runs, 0),
          items,
        },
      ];
    }),
  );

  const rows = blocks.flatMap((b) =>
    b.items.flatMap((i) => {
      const known: Partial<Record<(typeof RUN_COLUMNS)[number], string>> = {
        case: i.caseId,
        build: revision.toBuild.id,
        variant: approval.vehicleVariant,
        test_plan: approval.testPlanRevision,
        load: b.load,
      };
      return Array.from({ length: i.runs }, () => csvLine(RUN_COLUMNS.map((c) => known[c] ?? '')));
    }),
  );
  return {
    runs: blocks.reduce((n, b) => n + b.runs, 0),
    blocks,
    sheet: rows.length > 0 ? [RUN_COLUMNS.join(','), ...rows].join('\n') : '',
  };
}
