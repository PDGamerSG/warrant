import { describe, expect, it } from 'vitest';
import { CLOSED_ACCOUNT, reportAccounts, type AccountReporter } from '../../src/privacy/accounts';
import { saveAssessment } from '../../src/records/assessment';
import { auditFile, verifyAuditFile } from '../../src/records/audit-file';
import { toRecordViews } from '../../src/records/record-view';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';

const DAY = 86_400_000;
const ANSWERS = {
  otherSystems: 'Lane keeping.',
  changesFunctions: 'no' as const,
  changesApprovalParameter: 'yes' as const,
  changesInformationPackage: 'yes' as const,
  rxswinAfter: 'R152-SAMPLE-0002',
  affectsType: 'yes' as const,
  approvalSought: 'yes' as const,
  rationale: 'Because.',
  authorityStatus: 'notified-pending' as const,
  authorityReference: '',
};

async function used() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const { vector } = (await loadReview(f.store, 'U-102'))!;
  await saveAssessment(f.deps, { updateId: 'U-102', revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers: ANSWERS });
  const sent: Array<Array<{ accountId: string; updatedAt: string }>> = [];
  const answer = (closed: string[] = []): AccountReporter => async (accounts) => {
    sent.push(accounts);
    return accounts.filter((a) => closed.includes(a.accountId)).map((a) => ({ accountId: a.accountId, status: 'closed' as const }));
  };
  return { ...f, sent, answer };
}

describe('reporting the accounts Warrant keeps', () => {
  it('reports each account once a week, not on every daily run', async () => {
    const f = await used();
    expect(await reportAccounts(f.deps, f.answer())).toEqual({ reported: 1, erased: 0 });
    expect(f.sent).toEqual([[{ accountId: 'reviewer-1', updatedAt: '2026-12-01T09:00:00.000Z' }]]);
    f.advance(6 * DAY);
    expect(await reportAccounts(f.deps, f.answer())).toEqual({ reported: 0, erased: 0 });
    expect(f.sent).toHaveLength(1);
    f.advance(DAY);
    expect(await reportAccounts(f.deps, f.answer())).toEqual({ reported: 1, erased: 0 });
  });

  it('never reports a placeholder', async () => {
    const f = await used();
    await f.store.audit({ actor: 'unknown', action: 'a', subject: 's' }, 1);
    await f.store.audit({ actor: CLOSED_ACCOUNT, action: 'a', subject: 's' }, 1);
    await reportAccounts(f.deps, f.answer());
    expect(f.sent[0]!.map((a) => a.accountId)).toEqual(['reviewer-1']);
  });

  it('tries again the next day when Atlassian did not answer', async () => {
    const f = await used();
    await expect(reportAccounts(f.deps, () => Promise.reject(new Error('503')))).rejects.toThrow('503');
    f.advance(DAY);
    expect(await reportAccounts(f.deps, f.answer())).toEqual({ reported: 1, erased: 0 });
  });

  it('erases a closed account everywhere, and says so on the assessment it signed', async () => {
    const f = await used();
    const before = (await f.store.listRecords('U-102'))[0]!;
    expect(await reportAccounts(f.deps, f.answer(['reviewer-1']))).toEqual({ reported: 1, erased: 1 });
    const { counters: _counters, operations: _operations, ...kept } = f.store;
    const everything = JSON.stringify(Object.values(kept).map((m) => (m instanceof Map ? [...m.entries()] : m)));
    expect(everything).not.toContain('reviewer-1');
    const records = await f.store.listRecords('U-102');
    expect(records[0]).toMatchObject({ reviewer: CLOSED_ACCOUNT, resealed: { on: '2026-12-01', from: before.digest } });
    expect(toRecordViews(records, (await loadReview(f.store, 'U-102'))!)[0]).toMatchObject({
      digestVerified: true,
      status: 'current',
      resealed: { on: '2026-12-01', from: before.digest },
    });
    expect(verifyAuditFile(auditFile(records[0]!).text)).toBe(true);
    expect(await reportAccounts(f.deps, f.answer())).toEqual({ reported: 0, erased: 0 });
  });

  it('does not give a tampered assessment a new, valid digest', async () => {
    const f = await used();
    const record = f.store.records.get('U-102-A1')!;
    record.answers.rationale = 'Changed later.';
    await reportAccounts(f.deps, f.answer(['reviewer-1']));
    const records = await f.store.listRecords('U-102');
    expect(records[0]!.reviewer).toBe(CLOSED_ACCOUNT);
    expect(toRecordViews(records, (await loadReview(f.store, 'U-102'))!)[0]!.digestVerified).toBe(false);
  });
});
