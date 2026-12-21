import { describe, expect, it } from 'vitest';
import { defaultSpace } from '../../src/view/space';

const spaces = [{ id: '1', key: 'KAN', name: 'AEB Validation' }, { id: '2', key: 'TD', name: 'Tally Dev' }];

describe('the space that is already chosen', () => {
  it('is the only one there is', () => expect(defaultSpace([spaces[0]!], [])).toBe('1'));
  it('is the one that holds the newest work item of Warrant', () => {
    expect(defaultSpace(spaces, ['KAN-3', 'TD-9'])).toBe('2');
    expect(defaultSpace(spaces, ['TD-9', null])).toBe('2');
  });
  it('is the first one before Warrant has any work item, so that the sample can be loaded at once', () => {
    expect(defaultSpace(spaces, [])).toBe('1');
    expect(defaultSpace(spaces, [null, null])).toBe('1');
  });
  it('is left to the person when the work item is in a space they cannot use', () => {
    expect(defaultSpace(spaces, ['SECRET-1'])).toBeNull();
    expect(defaultSpace([], ['KAN-1'])).toBeNull();
  });
});
