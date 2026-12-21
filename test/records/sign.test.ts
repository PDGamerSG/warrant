import { beforeEach, describe, expect, it } from 'vitest';
import { CLOSED_ACCOUNT, reportAccounts } from '../../src/privacy/accounts';
import { saveAssessment, type AssessmentAnswers } from '../../src/records/assessment';
import { toRecordViews } from '../../src/records/record-view';
import { signAssessment } from '../../src/records/sign';
import { loadSample } from '../../src/sample/loader';
import { workflowAnswer } from '../../src/updates/gate';
import { startOver } from '../../src/updates/reset';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';

const ANSWERS: AssessmentAnswers = {
  otherSystems: 'Lane keeping reviewed separately.',
  changesFunctions: 'no',
  changesApprovalParameter: 'no',
  changesInformationPackage: 'no',
  rxswinAfter: 'R152-SAMPLE-0001',
  affectsType: 'no',
  approvalSought: 'no',
  rationale: 'Only the media app changes.',
  authorityStatus: 'not-notified',
  authorityReference: '',
};

describe('a second person signs an assessment', () => {
  let f: ReturnType<typeof fakeDeps>;
  const second = () => ({ ...f.deps, actor: 'reviewer-2' });
  const assess = async (updateId = 'U-101') => {
    const { vector } = (await loadReview(f.store, updateId))!;
    const saved = await saveAssessment(f.deps, { updateId, revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers: ANSWERS });
    if (!saved.ok) throw new Error(saved.error);
    return saved.record;
  };
  const view = async (updateId = 'U-101') => toRecordViews(await f.store.listRecords(updateId), (await loadReview(f.store, updateId))!, await f.store.listSignatures(updateId))[0]!;
  const agree = (record: { id: string; digest: string }) => ({ updateId: 'U-101', recordId: record.id, digest: record.digest, decision: 'agreed' as const, note: '' });

  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });

  it('and it shows who, when and with what answer', async () => {
    const record = await assess();
    expect((await view()).signature).toBeNull();
    expect(await signAssessment(second(), agree(record))).toEqual({ ok: true });
    expect((await view()).signature).toEqual({ by: 'reviewer-2', at: '2026-12-01T09:00:00.000Z', decision: 'agreed', note: '', fits: true });
  });

  it('who is never the person who saved it', async () => {
    const record = await assess();
    expect(await signAssessment(f.deps, agree(record))).toEqual({ ok: false, error: 'You saved U-101-A1 yourself. Someone else has to sign it.' });
    expect(await signAssessment({ ...f.deps, actor: 'unknown' }, agree(record))).toMatchObject({ ok: false });
    expect(await f.store.listSignatures('U-101')).toEqual([]);
  });

  it('once, and only for the assessment they were looking at', async () => {
    const record = await assess();
    expect(await signAssessment(second(), { ...agree(record), digest: 'other' })).toMatchObject({ ok: false, error: expect.stringContaining('Reload') });
    await signAssessment(second(), agree(record));
    expect(await signAssessment({ ...f.deps, actor: 'reviewer-3' }, agree(record))).toEqual({ ok: false, error: 'U-101-A1 is signed already.' });
    const next = await assess();
    expect(await signAssessment(second(), agree(record))).toMatchObject({ ok: false, error: expect.stringContaining('U-101-A2') });
    expect((await view()).signature).toBeNull();
    expect(await signAssessment(second(), { ...agree(next), decision: 'objected', note: '' })).toEqual({ ok: false, error: 'Say in at least 10 characters what is wrong with it.' });
    expect(await signAssessment(second(), { ...agree(next), decision: 'objected', note: 'The media app reads the speed signal.' })).toEqual({ ok: true });
    expect((await view()).attention).toContain('A second person objected: The media app reads the speed signal.');
  });

  it('and the stricter workflow rule waits for it, and for the open points', async () => {
    const issue = { id: (await f.store.getUpdate('U-101'))!.issueId };
    const record = await assess();
    expect(await workflowAnswer(f.store, { issue })).toEqual({ result: true });
    expect(await workflowAnswer(f.store, { issue }, true)).toEqual({ result: false, errorMessage: 'Warrant: U-101 cannot move on. U-101-A1 still needs the signature of a second person.' });
    await signAssessment(second(), agree(record));
    expect(await workflowAnswer(f.store, { issue }, true)).toEqual({ result: true });

    const braking = { id: (await f.store.getUpdate('U-102'))!.issueId };
    await assess('U-102');
    expect(await workflowAnswer(f.store, { issue: braking }, true)).toMatchObject({ result: false, errorMessage: expect.stringContaining('Still to be checked by a person') });
  });

  it('and a closed account leaves the signature, without its name', async () => {
    const record = await assess();
    await signAssessment(second(), agree(record));
    await reportAccounts(f.deps, async (accounts) => accounts.map((a) => ({ accountId: a.accountId, status: 'closed' as const })));
    expect((await view()).signature).toMatchObject({ by: CLOSED_ACCOUNT, fits: true });
  });

  it('and starting over takes it away with the assessment', async () => {
    await signAssessment(second(), agree(await assess()));
    await startOver(f.deps);
    expect(await f.store.listSignatures('U-101')).toEqual([]);
  });
});
