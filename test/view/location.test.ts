import { describe, expect, it } from 'vitest';
import { updateFromLocation } from '../../src/view/location';

describe('the update a link asks for', () => {
  it('reads it from the page address', () => {
    expect(updateFromLocation('https://x.atlassian.net/jira/software/projects/KAN/apps/a/b?update=U-101')).toBe('U-101');
  });

  it.each([[undefined], ['not a url'], ['https://x.atlassian.net/a'], ['https://x.atlassian.net/a?update=../x']])(
    'opens the AEB update for %s',
    (location) => {
      expect(updateFromLocation(location)).toBe('U-102');
    },
  );

  const update = (id: string, approvalId: string, stored = true) => ({ id, approvalId, stored });

  it('opens the newest own update when the sample was never loaded', () => {
    expect(updateFromLocation(undefined, [update('U-101', 'sample-approval', false), update('U-111', 'A-2'), update('U-1002', 'A-1'), update('U-103', 'A-1')])).toBe('U-1002');
  });

  it('opens the sample when it is loaded, or when there is nothing else', () => {
    expect(updateFromLocation(undefined, [update('U-102', 'sample-approval'), update('U-111', 'A-2')])).toBe('U-102');
    expect(updateFromLocation(undefined, [update('U-101', 'sample-approval', false)])).toBe('U-102');
  });
});
