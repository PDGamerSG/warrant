import { describe, expect, it } from 'vitest';
import { applyChange } from '../../src/engine/revision';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { notDecided } from '../../src/view/not-decided';

const after = (parameters: Record<string, number | string>, components: Record<string, string> = {}) =>
  notDecided(SAMPLE_CATALOG, SAMPLE_CATALOG.baseline, applyChange(SAMPLE_CATALOG.baseline, { parameters, components }, 'x', 9));

describe('what Warrant does not decide', () => {
  it('says that earlier braking makes false reactions more likely', () => {
    expect(after({ 'aeb.ttc_brake_s': 1.3 })[0]).toMatchObject({ title: 'False reactions', why: expect.stringContaining('more likely') });
    expect(after({ 'aeb.ttc_brake_s': 1.1 })[0]!.why).toContain('less likely');
  });

  it('stays for a change that leaves every test as it was', () => {
    expect(after({ 'aeb.warn_lead_s': 2.2 })).toHaveLength(2);
    expect(after({}, { 'aeb-ctrl': '4.2.0' }).map((q) => q.title)).toEqual(['False reactions', 'Failure warning and switching off', 'UN R13-H']);
  });

  it('names every other regulation the changed software also serves, whether it brakes or not', () => {
    const catalog = {
      ...SAMPLE_CATALOG,
      components: SAMPLE_CATALOG.components.map((c) => ({ ...c, regulations: c.key === 'ivi-app' ? ['UN R79'] : ['UN R13-H', 'UN R79'] })),
    };
    const questions = (components: Record<string, string>) =>
      notDecided(catalog, catalog.baseline, applyChange(catalog.baseline, { parameters: {}, components }, 'x', 9));
    expect(questions({ 'ivi-app': '9.1.0' })).toEqual([
      { id: 'UN R79', title: 'UN R79', why: 'Media app also serves this regulation. Warrant works out the UN R152 tests only.' },
    ]);
    expect(questions({ 'ivi-app': '9.1.0', 'aeb-ctrl': '4.2.0' }).map((q) => q.id)).toEqual(['false-reactions', 'failure-warning', 'UN R13-H', 'UN R79']);
    expect(questions({ 'ivi-app': '9.1.0', 'aeb-ctrl': '4.2.0' })[3]!.why).toContain('Braking controller and Media app also serve');
  });

  it('is empty when braking is not touched', () => {
    expect(after({ 'ivi.theme': 'light' }, { 'ivi-app': '9.1.0' })).toEqual([]);
  });
});
