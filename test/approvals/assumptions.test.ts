import { describe, expect, it } from 'vitest';
import type { Assumption } from '../../src/engine/types';
import { addAssumption, withdrawAssumption } from '../../src/approvals/assumptions';
import { today } from '../../src/approvals/catalog';
import { saveAssessment } from '../../src/records/assessment';
import { toRecordViews } from '../../src/records/record-view';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { approvalEditor } from '../../src/updates/access';
import { loadReview } from '../../src/updates/review';
import { toAssumptionRows } from '../../src/view/assumption-view';
import { parseAssumptionRequest, parseWithdrawRequest } from '../../src/view/requests';
import { PLAN, fakeDeps } from '../fakes/deps';

const MOVING = ['mov-mm-30', 'mov-mm-60', 'mov-ro-30', 'mov-ro-60'];
const REQUEST = { parameter: 'aeb.ttc_brake_s', lo: 1.0, hi: 1.2, caseIds: MOVING, basis: 'Study CS-21: moving targets unchanged.', expiresAt: null };

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const review = async (asOf = '2026-12-01') => (await loadReview(f.store, 'U-102', {}, asOf))!;
  return { ...f, review };
}

describe('adding an assumption', () => {
  it('carries the tests it names and fixes every other braking value', async () => {
    const f = await loaded();
    expect(await addAssumption(f.deps, SAMPLE_CATALOG, REQUEST)).toEqual({ ok: true, id: 'EQ-101' });
    const { result } = await f.review();
    expect(result.counts['carried-forward-under-assumption']).toBe(8);
    expect(result.cases.find((c) => c.caseId === 'mov-mm-30')!.assumptionId).toBe('EQ-101');
    const [stored] = await f.store.listAssumptions('sample-approval');
    // The theme and the media app are declared harmless, so the assumption need not state them.
    expect(stored).toMatchObject({
      baseline: { 'aeb.warn_lead_s': 2.0, 'aeb.max_speed_kph': 60 },
      baselineComponents: { 'aeb-ctrl': '4.1.0' },
      reviewer: 'reviewer-1',
      byAccount: true,
      approvedAt: '2026-12-01',
    });
    expect(Object.keys((stored as Assumption).baseline)).not.toContain('ivi.theme');
  });

  it('does not apply after its last day', async () => {
    const f = await loaded();
    await addAssumption(f.deps, SAMPLE_CATALOG, { ...REQUEST, expiresAt: '2026-12-10' });
    expect((await f.review('2026-12-10')).result.counts['needs-evidence']).toBe(1);
    expect((await f.review('2026-12-11')).result.counts['needs-evidence']).toBe(5);
    expect(await addAssumption(f.deps, SAMPLE_CATALOG, { ...REQUEST, expiresAt: '2026-11-30' })).toEqual({ ok: false, error: 'The last valid day is in the past.' });
  });
});

describe('withdrawing an assumption', () => {
  it('takes its tests back at once, and happens once', async () => {
    const f = await loaded();
    const request = { assumptionId: 'EQ-1', reason: 'Study CS-14 used another tyre.' };
    expect(await withdrawAssumption(f.deps, SAMPLE_CATALOG, request)).toEqual({ ok: true, id: 'EQ-1' });
    const { result } = await f.review();
    expect(result.counts).toMatchObject({ 'carried-forward': 1, 'needs-evidence': 9 });
    expect(await withdrawAssumption(f.deps, SAMPLE_CATALOG, request)).toEqual({ ok: false, error: 'EQ-1 was withdrawn already.' });
    expect(await withdrawAssumption(f.deps, SAMPLE_CATALOG, { ...request, assumptionId: 'EQ-999' })).toMatchObject({ ok: false });
  });

  it('shows who ended it and why', async () => {
    const f = await loaded();
    await withdrawAssumption(f.deps, SAMPLE_CATALOG, { assumptionId: 'EQ-1', reason: 'Study CS-14 used another tyre.' });
    const r = await f.review();
    const rows = toAssumptionRows(r.catalog, r.stored, r.result, r.input.asOf);
    expect(rows.map((x) => [x.id, x.status, x.carries])).toEqual([['EQ-1', 'withdrawn', 0], ['EQ-2', 'active', 0]]);
    expect(rows[0]!.withdrawal).toEqual({ reason: 'Study CS-14 used another tyre.', reviewer: 'reviewer-1', date: '2026-12-01' });
  });
});

describe('a saved assessment and the assumptions behind it', () => {
  const answers = {
    otherSystems: 'Lane keeping reviewed separately.',
    changesFunctions: 'no' as const,
    changesApprovalParameter: 'yes' as const,
    changesInformationPackage: 'yes' as const,
    rxswinAfter: 'R152-SAMPLE-0002',
    affectsType: 'yes' as const,
    approvalSought: 'yes' as const,
    rationale: 'The brake threshold is approval relevant.',
    authorityStatus: 'notified-pending' as const,
    authorityReference: '',
  };

  it('is out of date once an assumption is added, withdrawn or has expired', async () => {
    const f = await loaded();
    // saveAssessment evaluates on the real date, so the expiry is counted from there.
    const now = Date.now();
    const deps = { ...f.deps, nowMs: () => now };
    const expiresAt = today(now + 86_400_000);
    await addAssumption(deps, SAMPLE_CATALOG, { ...REQUEST, expiresAt });
    const before = await f.review(today(now));
    expect(await saveAssessment(deps, { updateId: 'U-102', revision: 2, evidence: 0, assumptions: 'sample-2', answers })).toMatchObject({ ok: false, stale: true });
    expect(await saveAssessment(deps, { updateId: 'U-102', revision: 2, evidence: 0, assumptions: before.vector.assumptions, answers })).toMatchObject({ ok: true });
    const status = async (asOf: string) => toRecordViews(await f.store.listRecords('U-102'), await f.review(asOf))[0]!;
    expect((await status(expiresAt)).status).toBe('current');
    expect(await status(today(now + 2 * 86_400_000))).toMatchObject({
      status: 'out-of-date',
      statusText: 'An assumption started or expired after this assessment.',
    });
    await withdrawAssumption(deps, SAMPLE_CATALOG, { assumptionId: 'EQ-2', reason: 'Replaced by a newer study.' });
    expect((await status(expiresAt)).statusText).toBe('The assumptions or the regulation profile changed.');
  });
});

describe('who may change assumptions', () => {
  it('asks for every update of the sample, because all of them rest on it', async () => {
    const f = await loaded();
    expect(await approvalEditor(f.deps, 'sample-approval')).toEqual({ ok: true });
    f.jira.readOnly.add(f.jira.byKey('KAN-1').id);
    expect(await approvalEditor(f.deps, 'sample-approval')).toEqual({ ok: false, error: 'This changes every update of the approval, and you cannot edit U-101.' });
  });
});

describe('the assumption form', () => {
  const form = { parameter: 'aeb.ttc_brake_s', lo: '1.0', hi: '1.2', caseIds: ['mov-mm-30', 'mov-mm-30', 'x'], basis: 'Study CS-21: moving targets unchanged.', expiresAt: '' };

  it('accepts a range, tests and a basis', () => {
    expect(parseAssumptionRequest(form, SAMPLE_CATALOG)).toEqual({ ok: true, ...REQUEST, caseIds: ['mov-mm-30'] });
  });

  it.each([
    ['a value that can change', { parameter: 'ivi.theme' }, 'Choose the braking value the assumption is about.'],
    ['a range in order', { lo: '1.3' }, 'Give a range inside 0.6 to 1.8 s, lowest value first.'],
    ['cases', { caseIds: [] }, 'Choose the tests the assumption covers.'],
    ['a basis', { basis: 'because' }, 'Say what the assumption rests on, such as a study and its result.'],
    ['a real last day', { expiresAt: '2026-02-30' }, 'Give the last valid day as a date.'],
  ])('asks for %s', (_name, patch, error) => {
    expect(parseAssumptionRequest({ ...form, ...patch }, SAMPLE_CATALOG)).toEqual({ ok: false, error });
  });

  it('asks why an assumption is withdrawn', () => {
    expect(parseWithdrawRequest({ assumptionId: 'EQ-1', reason: 'old' })).toMatchObject({ ok: false });
    expect(parseWithdrawRequest({ assumptionId: "EQ-1' OR 1", reason: 'A long enough reason.' })).toMatchObject({ ok: false });
  });
});
