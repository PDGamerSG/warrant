// Atlassian asks every app that keeps personal data to report the accounts behind it
// every seven days, and to erase the ones that were closed. Warrant keeps account ids
// only: who saved, resolved or withdrew something. Names come from Jira at the moment a
// page shows them, so an account that merely changed leaves nothing to refresh.

import { isIntact, sealed } from '../records/assessment';
import { digestOf } from '../records/digest';
import type { AssessmentRecord } from '../records/types';
import type { Store } from '../store/types';
import { CLOSED_ACCOUNT } from './closed';

export { CLOSED_ACCOUNT };

export type AccountReporter = (
  accounts: Array<{ accountId: string; updatedAt: string }>,
) => Promise<Array<{ accountId: string; status: 'updated' | 'closed' }>>;

/** Seven days, less an hour, because the daily run does not start at the same minute each day. */
const CYCLE_MS = 7 * 86_400_000 - 3_600_000;

const isAccount = (id: string) => id !== 'unknown' && id !== CLOSED_ACCOUNT && /^[A-Za-z0-9:-]{1,128}$/.test(id);

function replaceIn<T>(value: T, accountId: string): T {
  if (value === accountId) return CLOSED_ACCOUNT as T;
  if (Array.isArray(value)) return value.map((v: unknown) => replaceIn(v, accountId)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replaceIn(v as unknown, accountId)])) as T;
  }
  return value;
}

/** The same assessment without the account. An assessment that was not intact before does not become so. */
function without(record: AssessmentRecord, accountId: string, on: string): AssessmentRecord {
  const { digest, resealed, ...content } = replaceIn(record, accountId);
  if (!isIntact(record)) return { ...content, digest, ...(resealed && { resealed }) };
  return { ...content, digest: digestOf(content), resealed: { on, from: resealed?.from ?? digest } };
}

async function eraseAccount(store: Store, accountId: string, on: string): Promise<void> {
  for (const { id } of await store.listUpdates()) {
    for (const record of await store.listRecords(id)) {
      if (JSON.stringify(sealed(record)).includes(JSON.stringify(accountId))) await store.replaceRecord(without(record, accountId, on));
    }
  }
  await store.replaceAccount(accountId, CLOSED_ACCOUNT);
}

/** Reports the accounts whose seven days are over, and erases the closed ones. */
export async function reportAccounts(
  { store, nowMs }: { store: Store; nowMs: () => number },
  report: AccountReporter,
): Promise<{ reported: number; erased: number }> {
  const now = nowMs();
  const due = (await store.listAccounts()).filter((a) => isAccount(a.accountId) && (a.reportedMs === null || now - a.reportedMs >= CYCLE_MS));
  if (due.length === 0) return { reported: 0, erased: 0 };
  const answers = await report(due.map((a) => ({ accountId: a.accountId, updatedAt: new Date(a.reportedMs ?? a.sinceMs).toISOString() })));
  const closed = new Set(answers.filter((a) => a.status === 'closed').map((a) => a.accountId));
  for (const id of closed) await eraseAccount(store, id, new Date(now).toISOString().slice(0, 10));
  // Marked last, so an interrupted erasure is repeated the next day.
  await store.markReported(due.map((a) => a.accountId).filter((id) => !closed.has(id)), now);
  return { reported: due.length, erased: closed.size };
}
