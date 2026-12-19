import { describe, expect, it } from 'vitest';
import { evaluateUpdate } from '../../src/engine/evaluate';
import { sampleInput } from '../../src/sample/aeb-sample';
import { toUpdateView } from '../../src/view/update-view';

describe('why a change does not matter to braking', () => {
  it('names who declared it, when and on what basis', () => {
    const input = sampleInput('U-101');
    const view = toUpdateView(evaluateUpdate(input), input);
    expect(view.declarations).toEqual([
      { item: 'Display theme', says: 'declared not to affect braking', by: 'System engineer (sample)', date: '2026-02-03', basis: 'Interface review IR-31 (sample): not read by any braking function.' },
      { item: 'Media app', says: 'declared not to affect braking', by: 'System engineer (sample)', date: '2026-02-03', basis: 'Interface review IR-31 (sample): no signal to the braking controller.' },
    ]);
  });

  it('says nothing about changes that do influence braking', () => {
    const input = sampleInput('U-102');
    expect(toUpdateView(evaluateUpdate(input), input).declarations).toEqual([]);
  });
});
