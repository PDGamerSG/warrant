// What would close the open cases, besides driving every run. It asks the rule itself:
// the same evaluation, once with a hypothetical assumption, once with one change left
// out. Nothing here is stored, and nothing here says that a study would succeed.

import { runsNeeded } from './effort';
import { evaluateUpdate, influencesGroup, type EvaluateInput } from './evaluate';
import { ALL_GROUPS } from './regulation';
import type { Assumption, CaseResult, UpdateResult } from './types';

/** One study of one value that would carry open cases, if its result allowed the assumption. */
export interface StudyWay {
  parameter: string;
  /** From the value the runs were driven with to the new one. */
  lo: number;
  hi: number;
  caseIds: string[];
  runsSaved: number;
}

/** What is left to drive when one of several changes stays out of the update. */
export interface WithoutWay {
  kind: 'parameter' | 'component';
  key: string;
  runsNeeded: number;
}

export interface Ways {
  runsNeeded: number;
  studies: StudyWay[];
  /** Cheapest first; empty when the update changes one thing only. */
  without: WithoutWay[];
}

const kept = (c: CaseResult) => c.state.startsWith('carried-forward');

const pick = <T>(values: Record<string, T>, wanted: (key: string) => boolean): Record<string, T> =>
  Object.fromEntries(Object.entries(values).filter(([k]) => wanted(k)));

export function waysToClose(input: EvaluateInput, result: UpdateResult = evaluateUpdate(input)): Ways {
  const needed = runsNeeded(result.cases);
  if (result.cases.every(kept)) return { runsNeeded: needed, studies: [], without: [] };
  const { fromBuild, toBuild } = input.revision;
  const braking = (defs: ReadonlyArray<{ key: string; influences: string[] | null }>) => (key: string) =>
    ALL_GROUPS.some((g) => influencesGroup(defs.find((d) => d.key === key)?.influences, g));
  const [isBrakingValue, isBrakingPart] = [braking(input.parameters), braking(input.components)];
  const parameters = result.changedParameters.filter(isBrakingValue);
  const components = result.changedComponents.filter(isBrakingPart);

  const studies = parameters.flatMap((parameter): StudyWay[] => {
    const [from, to] = [fromBuild.parameters[parameter], toBuild.parameters[parameter]];
    if (typeof from !== 'number' || typeof to !== 'number') return [];
    const study: Assumption = {
      id: 'ZZ-study',
      parameter,
      lo: Math.min(from, to),
      hi: Math.max(from, to),
      caseIds: result.cases.filter((c) => !kept(c)).map((c) => c.caseId),
      // Every other braking value stays as approved; what does not touch braking may change.
      baseline: pick(fromBuild.parameters, (k) => k !== parameter && isBrakingValue(k)),
      baselineComponents: pick(fromBuild.components, isBrakingPart),
      basis: 'hypothetical',
      reviewer: 'hypothetical',
      approvedAt: input.asOf,
    };
    const then = evaluateUpdate({ ...input, evidence: { ...input.evidence, assumptions: [...input.evidence.assumptions, study] } });
    const closed = then.cases.filter((c, i) => kept(c) && !kept(result.cases[i]!)).map((c) => c.caseId);
    return closed.length > 0
      ? [{ parameter, lo: study.lo, hi: study.hi, caseIds: closed, runsSaved: needed - runsNeeded(then.cases) }]
      : [];
  });

  const leftOut = [
    ...parameters.map((key) => ({ kind: 'parameter' as const, key })),
    ...components.map((key) => ({ kind: 'component' as const, key })),
  ];
  const without =
    leftOut.length < 2
      ? []
      : leftOut
          .map(({ kind, key }): WithoutWay => {
            const field = kind === 'parameter' ? 'parameters' : 'components';
            const build = { ...toBuild, [field]: { ...toBuild[field], [key]: fromBuild[field][key]! } };
            const then = evaluateUpdate({ ...input, revision: { ...input.revision, toBuild: build } });
            return { kind, key, runsNeeded: runsNeeded(then.cases) };
          })
          .sort((a, b) => a.runsNeeded - b.runsNeeded);
  return { runsNeeded: needed, studies, without };
}
