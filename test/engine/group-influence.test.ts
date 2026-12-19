import { describe, expect, it } from 'vitest';
import { evaluateUpdate } from '../../src/engine/evaluate';
import { casesFor } from '../../src/engine/regulation';
import type { CaseState } from '../../src/engine/types';
import { build, evidence, input, run } from '../helpers';

const cases = casesFor('M1', ['car', 'pedestrian', 'bicycle']);

/** Two passing runs per case on the old build, then one value that only crossing tests depend on changes. */
function after(influences: string[] | null, change: { parameter?: boolean; component?: boolean }) {
  const extra = { 'aeb.crossing_ttc_s': 1.0 };
  const b0 = build('B0', extra, { 'camera-fw': '2.0.0' });
  const b1 = build('B1', change.parameter ? { 'aeb.crossing_ttc_s': 1.1 } : extra, { 'camera-fw': change.component ? '2.1.0' : '2.0.0' });
  const runs = cases.flatMap((c) =>
    [1, 2].map((n) => ({
      ...run(`${c.id}-${n}`, b0),
      caseId: c.id,
      setup: { ...run('x', b0).setup, subjectSpeed: c.subjectSpeed.nominal, targetSpeed: c.targetSpeed?.nominal ?? null, load: c.load },
    })),
  );
  const base = input(b0, b1, evidence({ runs }));
  const result = evaluateUpdate({
    ...base,
    approval: { ...base.approval, cases },
    parameters: [...base.parameters, { key: 'aeb.crossing_ttc_s', label: 'Crossing threshold', unit: 's', influences }],
    components: [...base.components, { key: 'camera-fw', label: 'Camera software', influences }],
  });
  const states = (prefix: string[]) =>
    new Set(result.cases.filter((c) => prefix.some((p) => c.caseId.startsWith(p))).map((c): CaseState => c.state));
  return { car: states(['stat', 'mov']), pedestrian: states(['ped']), bicycle: states(['bike']), result };
}

describe('a value that only some test groups depend on', () => {
  it.each(['parameter', 'component'] as const)('keeps the evidence of the other groups when the %s changes', (kind) => {
    const r = after(['aeb.pedestrian', 'aeb.bicycle'], { [kind]: true });
    expect([...r.car]).toEqual(['carried-forward']);
    expect([...r.pedestrian]).toEqual(['needs-evidence']);
    expect([...r.bicycle]).toEqual(['needs-evidence']);
    expect(r.result.noImpactIdentified).toBe(false);
  });

  it('can name one group', () => {
    const r = after(['aeb.bicycle'], { parameter: true });
    expect([...r.pedestrian]).toEqual(['carried-forward']);
    expect([...r.bicycle]).toEqual(['needs-evidence']);
  });

  it('touches every group when nothing is declared', () => {
    const r = after(null, { parameter: true });
    expect([...r.car]).toEqual(['needs-evidence']);
  });

  it('is no impact only when no group is named', () => {
    expect(after(['infotainment'], { parameter: true }).result.noImpactIdentified).toBe(true);
  });

});
