import { describe, expect, it } from 'vitest';
import { exampleApproval } from '../../src/approvals/example';
import { checkApproval } from '../../src/approvals/setup';
import { catalogInput } from '../../src/approvals/catalog';
import { sampleInput } from '../../src/sample/aeb-sample';
import { editableParameters } from '../../src/view/edits';
import { toMapView } from '../../src/view/map-view';
import { plainChange, valueGrid } from '../../src/view/value-grid';

const PARAMETER = { key: 'aeb.ttc_brake_s', label: 'Brake threshold', meaning: '', unit: 's', lo: 0.6, hi: 1.8, step: 0.05, proposed: 1.1 };

describe('the grid of tests against values', () => {
  it('has one row per test and one cell per value', () => {
    const grid = valueGrid(toMapView(sampleInput('U-102'), PARAMETER));
    expect(grid.rows).toHaveLength(10);
    expect(grid.same).toEqual([]);
    const row = grid.rows.find((r) => r.caseId === 'stat-ro-60')!;
    expect(row.cells.map((c) => c.mark)).toEqual(['+2', '+2', '+1', '+2', '✓', '+2']);
    expect(grid.rows.find((r) => r.caseId === 'stat-mm-40')!.cells.map((c) => c.mark)).toEqual(['+2', '≈', '≈', '≈', '✓', '+2']);
  });

  it('puts tests that never change into one line instead of rows', () => {
    const checked = checkApproval(exampleApproval(), '2026-12-20');
    if (!checked.ok) throw new Error('the example should pass');
    const { catalog } = checked;
    const { baseline } = catalog;
    const input = catalogInput(catalog, 'U-1', { revision: 1, buildId: 'x', buildSeq: 99, parameters: { ...baseline.parameters, 'aeb.crossing_ttc_s': 1.1 }, components: baseline.components });
    const [crossing] = editableParameters(catalog.parameters, baseline, input.revision.toBuild);
    const grid = valueGrid(toMapView(input, crossing!));
    expect(grid.rows).toHaveLength(12);
    expect(grid.same).toEqual([{ state: 'carried-forward', stateLabel: 'Still counts', tests: 10 }]);
  });
});

describe('a change in plain words', () => {
  it.each([
    ['seconds before impact at which emergency braking starts', 1.2, 1.1, 'Emergency braking starts 1.1 s before impact instead of 1.2 s, so later.'],
    ['seconds before impact at which the driver is warned', 2, 2.2, 'The driver is warned 2.2 s before impact instead of 2 s, so earlier.'],
  ])('says which way %s moves', (meaning, from, to, text) => {
    expect(plainChange({ meaning, unit: 's', current: from }, to)).toBe(text);
  });

  it('says nothing where the direction is not known or nothing moves', () => {
    expect(plainChange({ meaning: 'speed up to which emergency braking is active', unit: 'km/h', current: 60 }, 80)).toBeNull();
    expect(plainChange({ meaning: 'seconds before impact at which emergency braking starts', unit: 's', current: 1.2 }, 1.2)).toBeNull();
  });
});
