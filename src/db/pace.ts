// Forge SQL refuses more than 150 queries a second for one site. A page that compares many
// vehicles can need more than that, so queries beyond a first burst are spread out: a large
// page takes a moment longer instead of failing.

type Sleep = (ms: number) => Promise<void>;

/** Returns a function to await before each query. At most `burst` start at once, then `perSecond` in each second. */
export function pacer(
  perSecond: number,
  burst: number,
  now: () => number = Date.now,
  sleep: Sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
): () => Promise<void> {
  const interval = 1000 / perSecond;
  let next = 0;
  return async () => {
    const time = now();
    const at = Math.max(next, time - (burst - 1) * interval);
    next = at + interval;
    if (at > time) await sleep(at - time);
  };
}
