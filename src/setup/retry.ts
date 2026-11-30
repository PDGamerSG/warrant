export interface RetryOptions {
  timeoutMs: number;
  delayMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Calls fn until it succeeds or the deadline passes, then rethrows the last error. */
export async function retryUntil<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const deadline = now() + options.timeoutMs;
  let lastError: unknown = new Error('retryUntil: no attempt was made');
  while (now() < deadline) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      await sleep(options.delayMs);
    }
  }
  throw lastError;
}
