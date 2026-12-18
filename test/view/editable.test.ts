import { describe, expect, it } from 'vitest';
import { editableParameters } from '../../src/view/edits';

describe('editable parameters', () => {
  it('offers the brake threshold on the AEB update with its bounds', () => {
    expect(editableParameters('U-102')).toEqual([{ key: 'aeb.ttc_brake_s', unit: 's', lo: 0.6, hi: 1.8, step: 0.05, proposed: 1.1 }]);
  });

  it('offers nothing on an update that changes no numeric AEB parameter', () => {
    expect(editableParameters('U-101')).toEqual([]);
  });
});
