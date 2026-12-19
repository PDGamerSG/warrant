import { describe, expect, it } from 'vitest';
import { evaluateUpdate } from '../../src/engine/evaluate';
import { applyChange } from '../../src/engine/revision';
import { SAMPLE_CATALOG, sampleInput } from '../../src/sample/aeb-sample';
import type { CaseState, UpdateResult } from '../../src/engine/types';

const states = (r: UpdateResult): Record<string, CaseState> =>
  Object.fromEntries(r.cases.map((c) => [c.caseId, c.state]));

describe('revision builds', () => {
  it('apply parameter and component changes to the from-build', () => {
    const from = SAMPLE_CATALOG.baseline;
    const to = applyChange(from, { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} }, 'X', 99);
    expect(to).toMatchObject({ id: 'X', seq: 99, lineage: from.lineage });
    expect(to.parameters['aeb.ttc_brake_s']).toBe(1.1);
    expect(to.parameters['aeb.warn_lead_s']).toBe(from.parameters['aeb.warn_lead_s']);
    expect(from.parameters['aeb.ttc_brake_s']).toBe(1.2);
  });
});

describe('AEB sample approval', () => {
  it('identifies no impact for the infotainment update and carries every case', () => {
    const r = evaluateUpdate(sampleInput('U-101'));
    expect(r.noImpactIdentified).toBe(true);
    expect(r.counts['carried-forward']).toBe(10);
  });

  it('splits the brake-threshold update at 1.1 s as the judge path describes', () => {
    const r = evaluateUpdate(sampleInput('U-102'));
    expect(r.noImpactIdentified).toBe(false);
    expect(states(r)).toEqual({
      'stat-mm-20': 'carried-forward-under-assumption',
      'stat-mm-40': 'carried-forward-under-assumption',
      'stat-mm-60': 'carried-forward',
      'stat-ro-20': 'carried-forward-under-assumption',
      'stat-ro-42': 'carried-forward-under-assumption',
      'stat-ro-60': 'needs-evidence',
      'mov-mm-30': 'needs-evidence',
      'mov-mm-60': 'needs-evidence',
      'mov-ro-30': 'needs-evidence',
      'mov-ro-60': 'needs-evidence',
    });
    const ro60 = r.cases.find((c) => c.caseId === 'stat-ro-60');
    expect(ro60?.reason).toBe('second-run-needed');
    const moving = r.cases.filter((c) => c.caseId.startsWith('mov-'));
    expect(new Set(moving.map((c) => c.reason))).toEqual(new Set(['no-assumption-for-case']));
  });

  it('needs evidence for every case once the threshold moves to 0.9 s', () => {
    const r = evaluateUpdate(sampleInput('U-102', { 'aeb.ttc_brake_s': 0.9 }));
    expect(r.counts['needs-evidence']).toBe(10);
    const assumed = r.cases.find((c) => c.caseId === 'stat-mm-40');
    expect(assumed?.reason).toBe('outside-assumption-range');
  });

  it('labels every run as sample data with a lab report reference', () => {
    for (const run of SAMPLE_CATALOG.runs) {
      expect(run.source.ref).toMatch(/^SAMPLE-LAB-/);
    }
  });
});
