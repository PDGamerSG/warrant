import { describe, expect, it } from 'vitest';
import { applyChange } from '../../src/engine/revision';
import { BASELINE, SAMPLE_PARAMETERS } from '../../src/sample/aeb-sample';
import { editableParameters } from '../../src/view/edits';

describe('values a reviewer can try', () => {
  it('offers every AEB number, the changed one first', () => {
    const to = applyChange(BASELINE, { parameters: { 'aeb.warn_lead_s': 2.2 }, components: {} }, 'b', 2);
    expect(editableParameters(SAMPLE_PARAMETERS, BASELINE, to).map((p) => [p.key, p.proposed])).toEqual([
      ['aeb.warn_lead_s', 2.2],
      ['aeb.ttc_brake_s', 1.2],
      ['aeb.max_speed_kph', 60],
    ]);
  });

  it('names each one in plain words', () => {
    expect(editableParameters(SAMPLE_PARAMETERS, BASELINE, BASELINE)[0]).toEqual({
      key: 'aeb.ttc_brake_s',
      label: 'Brake threshold',
      meaning: 'seconds before impact at which emergency braking starts',
      unit: 's',
      lo: 0.6,
      hi: 1.8,
      step: 0.05,
      proposed: 1.2,
    });
  });
});
