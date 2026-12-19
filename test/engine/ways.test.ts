import { describe, expect, it } from 'vitest';
import { waysToClose } from '../../src/engine/ways';
import { sampleInput } from '../../src/sample/aeb-sample';
import { assumption, build, evidence, input, run } from '../helpers';

describe('what would close the open cases', () => {
  it('counts what one study over the changed value would save, without changing anything', () => {
    const ways = waysToClose(sampleInput('U-102'));
    expect(ways.runsNeeded).toBe(9);
    expect(ways.studies).toEqual([
      {
        parameter: 'aeb.ttc_brake_s',
        lo: 1.1,
        hi: 1.2,
        caseIds: ['stat-ro-60', 'mov-mm-30', 'mov-mm-60', 'mov-ro-30', 'mov-ro-60'],
        runsSaved: 9,
      },
    ]);
  });

  it('offers no study when nothing is open', () => {
    expect(waysToClose(sampleInput('U-101'))).toEqual({ runsNeeded: 0, studies: [], without: [] });
  });

  it('names the change that costs the evidence when several came together', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }, { 'ivi-app': '9.1.0' });
    const runs = [run('r1', b0), run('r2', b0)];
    const only = { ...input(b0, b1, evidence({ runs, assumptions: [assumption('EQ-1', { baselineComponents: { 'aeb-ctrl': '4.1.0' }, baseline: { 'aeb.warn_lead_s': 2.0, 'aeb.max_speed_kph': 60, 'misc.untagged': 1 } })] })) };
    const one = { ...only, approval: { ...only.approval, cases: only.approval.cases.filter((c) => c.id === 'stat-mm-40') } };
    const ways = waysToClose(one);
    expect(ways.runsNeeded).toBe(2);
    // Two values differ and assumptions never combine, so no single study helps.
    expect(ways.studies).toEqual([]);
    expect(ways.without).toEqual([
      { kind: 'parameter', key: 'aeb.warn_lead_s', runsNeeded: 0 },
      { kind: 'parameter', key: 'aeb.ttc_brake_s', runsNeeded: 2 },
    ]);
  });

  it('does not offer a study for a case that failed on the new value or is on hold', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.ttc_brake_s': 1.1 });
    const runs = [run('r1', b0), run('r2', b0), run('r3', b1, { impactSpeed: 12 })];
    const base = input(b0, b1, evidence({ runs }));
    const one = { ...base, approval: { ...base.approval, cases: base.approval.cases.filter((c) => c.id === 'stat-mm-40') } };
    expect(waysToClose(one)).toMatchObject({ runsNeeded: 2, studies: [] });
  });

  it('says nothing about leaving a change out when there is only one', () => {
    expect(waysToClose(sampleInput('U-102')).without).toEqual([]);
  });
});
