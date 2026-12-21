import { describe, expect, it } from 'vitest';
import { pacer } from '../../src/db/pace';

describe('the pace of database queries', () => {
  /** When each of n queries asked for at once may start, in ms. */
  const starts = async (n: number, perSecond: number, burst: number) => {
    let now = 1_000_000;
    const at: number[] = [];
    const pace = pacer(perSecond, burst, () => now, async (ms) => void at.push(ms));
    for (let i = 0; i < n; i++) {
      const before = at.length;
      await pace();
      if (at.length === before) at.push(0);
    }
    return { at, later: (ms: number) => (now += ms), pace };
  };

  it('lets a page start at once and never passes the limit of one second', async () => {
    const { at } = await starts(400, 80, 60);
    expect(at.slice(0, 60)).toEqual(Array(60).fill(0));
    for (let from = 0; from < 4000; from += 50) expect(at.filter((t) => t >= from && t < from + 1000).length).toBeLessThanOrEqual(141);
    expect(at.at(-1)).toBeLessThan(4400);
  });

  it('starts at once again after a pause', async () => {
    const { at, later, pace } = await starts(200, 80, 60);
    later(10_000);
    const before = at.length;
    await pace();
    expect(at.length).toBe(before);
  });
});
