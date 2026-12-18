import { describe, expect, it } from 'vitest';
import { updateFromLocation } from '../../src/view/location';

describe('the update a link asks for', () => {
  it('reads it from the page address', () => {
    expect(updateFromLocation('https://x.atlassian.net/jira/software/projects/KAN/apps/a/b?update=U-101')).toBe('U-101');
  });

  it.each([[undefined], ['not a url'], ['https://x.atlassian.net/a'], ['https://x.atlassian.net/a?update=U-999']])(
    'opens the AEB update for %s',
    (location) => {
      expect(updateFromLocation(location)).toBe('U-102');
    },
  );
});
