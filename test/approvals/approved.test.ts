import { beforeEach, describe, expect, it } from 'vitest';
import { approvedSoftware } from '../../src/approvals/approved';
import { loadCatalog } from '../../src/approvals/load';
import { saveAssessment, type AssessmentAnswers } from '../../src/records/assessment';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { createUpdate } from '../../src/updates/create';
import { overview } from '../../src/updates/overview';
import { checkRelease, releaseRisks } from '../../src/updates/release';
import { loadReview } from '../../src/updates/review';
import { rebaseUpdate, saveRevision } from '../../src/updates/revisions';
import { approvalRegister } from '../../src/view/register-view';
import { PLAN, fakeDeps } from '../fakes/deps';

const ANSWERS: AssessmentAnswers = {
  otherSystems: 'Lane keeping reviewed separately.',
  changesFunctions: 'no',
  changesApprovalParameter: 'yes',
  changesInformationPackage: 'yes',
  rxswinAfter: 'R152-SAMPLE-0002',
  affectsType: 'yes',
  approvalSought: 'yes',
  rationale: 'The brake threshold is approval relevant.',
  authorityStatus: 'extension-granted',
  authorityReference: 'Ext. 01',
};
const SAMPLE = 'sample-approval';

describe('the approved software after an extension', () => {
  let f: ReturnType<typeof fakeDeps>;
  const review = async (id: string) => (await loadReview(f.store, id))!;
  const assess = async (id: string, patch: Partial<AssessmentAnswers> = {}) => {
    const { vector } = await review(id);
    f.advance(1000);
    const saved = await saveAssessment(f.deps, { updateId: id, revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers: { ...ANSWERS, ...patch } });
    if (!saved.ok) throw new Error(saved.error);
  };
  const newest = async () => (await loadCatalog(f.store, SAMPLE))!;
  const warn = async (catalog = SAMPLE_CATALOG) => {
    const made = await createUpdate(f.deps, PLAN, catalog, { title: 'Earlier warning', edits: { 'aeb.warn_lead_s': 2.2 }, components: {}, retryOf: null });
    if (!made.ok) throw new Error(made.error);
    return made.updateId;
  };

  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });

  it('is the software of the approval until an extension is granted', async () => {
    await assess('U-102', { authorityStatus: 'notified-pending' });
    expect(await newest()).toEqual(SAMPLE_CATALOG);
    expect(await approvedSoftware(f.store, SAMPLE_CATALOG)).toMatchObject([{ rxswin: 'R152-SAMPLE-0001', reference: null }]);
  });

  it('moves to the updated software once one is, with its own RXSWIN', async () => {
    await assess('U-102');
    const now = await newest();
    expect(now.baseline).toMatchObject({ id: 'U-102-b1003', rxswin: 'R152-SAMPLE-0002', parameters: { 'aeb.ttc_brake_s': 1.1, 'ivi.theme': 'dark' } });
    expect(now.approval.rxswin).toBe('R152-SAMPLE-0002');
    expect(await approvedSoftware(f.store, SAMPLE_CATALOG)).toMatchObject([
      { rxswin: 'R152-SAMPLE-0001' },
      { rxswin: 'R152-SAMPLE-0002', reference: 'Ext. 01', updateId: 'U-102', build: { id: 'U-102-b1003' } },
    ]);
  });

  it('goes back when the assessment is corrected', async () => {
    await assess('U-102');
    await assess('U-102', { authorityStatus: 'refused' });
    expect((await newest()).baseline.id).toBe('sample-b0');
  });

  it('lets a new update start from it, and still compares every run with the software it was driven on', async () => {
    await assess('U-102');
    const id = await warn(await newest());
    const { input, result } = await review(id);
    expect(input.revision.fromBuild.id).toBe('U-102-b1003');
    expect(result.changedParameters).toEqual(['aeb.warn_lead_s']);
    expect(input.revision.toBuild.parameters).toMatchObject({ 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 });
    // An extension does not turn old runs into runs on the new software: small steps must not add up unseen.
    expect(result.counts['needs-evidence']).toBe(10);
  });

  it('leaves older updates on the software they were assessed against, and says so', async () => {
    const id = await warn();
    await assess('U-102');
    const old = await review(id);
    expect(old.catalog.baseline.id).toBe('sample-b0');
    expect(old.result.counts['carried-forward-under-assumption']).toBe(10);
    const row = (await overview(f.deps)).rows.find((r) => r.updateId === id)!;
    expect(row.change).toBe('Warning lead time 2 s to 2.2 s');
    // Both still start from the first software, so what they come to together is known.
    expect(await releaseRisks(f.deps, (await f.store.getUpdate(id))!)).toMatchObject([{ updateId: 'U-102', kept: 0 }]);
    const later = await warn(await newest());
    expect(await releaseRisks(f.deps, (await f.store.getUpdate(later))!)).toEqual([]);
    expect(await checkRelease(f.deps, [id, later])).toEqual({
      ok: false,
      error: 'These updates start from different approved software. Move the older ones to the newest first.',
    });
  });

  it('keeps that software when a revision is saved, and moves on only when asked', async () => {
    const id = await warn();
    await assess('U-102');
    await saveRevision(f.deps, { updateId: id, baseRevision: 1, edits: { 'aeb.warn_lead_s': 2.3 } });
    expect((await review(id)).catalog.baseline.id).toBe('sample-b0');
    expect(await rebaseUpdate(f.deps, { updateId: id, baseRevision: 2 })).toEqual({ ok: true, revision: 3 });
    const moved = await review(id);
    expect(moved.catalog.baseline.id).toBe('U-102-b1003');
    expect(moved.revision.parameters).toMatchObject({ 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.3 });
    expect(await rebaseUpdate(f.deps, { updateId: id, baseRevision: 3 })).toMatchObject({ ok: false });
    expect(await rebaseUpdate(f.deps, { updateId: id, baseRevision: 1 })).toMatchObject({ ok: false, stale: true });
  });

  it('gives the register the same two pieces of software', async () => {
    await assess('U-102');
    const rows = await approvalRegister(f.deps, SAMPLE_CATALOG);
    expect(rows.map((r) => [r.rxswin, r.build])).toEqual([
      ['R152-SAMPLE-0001', 'sample-b0'],
      ['R152-SAMPLE-0002', 'U-102-b1003'],
    ]);
  });
});
