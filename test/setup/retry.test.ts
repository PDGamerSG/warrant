import { describe, expect, it } from 'vitest';
import { retryUntil } from '../../src/setup/retry';

const fakeClock = () => {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
};

describe('retryUntil', () => {
  it('returns the first success', async () => {
    let calls = 0;
    const clock = fakeClock();
    const result = await retryUntil(async () => {
      calls += 1;
      if (calls < 3) throw new Error('DDL rate limit');
      return 'done';
    }, { timeoutMs: 60_000, delayMs: 2_000, ...clock });
    expect(result).toBe('done');
    expect(calls).toBe(3);
  });

  it('throws the last error once the deadline passes', async () => {
    let calls = 0;
    const clock = fakeClock();
    await expect(
      retryUntil(async () => {
        calls += 1;
        throw new Error(`attempt ${calls}`);
      }, { timeoutMs: 5_000, delayMs: 2_000, ...clock }),
    ).rejects.toThrow('attempt 3');
  });
});
