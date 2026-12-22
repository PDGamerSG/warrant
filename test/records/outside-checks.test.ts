import { beforeEach, describe, expect, it } from 'vitest';
import { saveAssessment, type AssessmentAnswers } from '../../src/records/assessment';
import { toDossier } from '../../src/records/dossier';
import { toRecordViews } from '../../src/records/record-view';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { parseAssessmentRequest } from '../../src/view/requests';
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
  authorityStatus: 'notified-pending',
  authorityReference: '',
};

describe('checks the rules do not decide', () => {
  let f: ReturnType<typeof fakeDeps>;
  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });

  const assess = async (checks?: AssessmentAnswers['checks'], updateId = 'U-102') => {
    const { vector } = (await loadReview(f.store, updateId))!;
    const saved = await saveAssessment(f.deps, { updateId, revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers: { ...ANSWERS, ...(checks && { checks }) } });
    if (!saved.ok) throw new Error(saved.error);
    return saved.record;
  };
  const view = async (updateId = 'U-102') => toRecordViews(await f.store.listRecords(updateId), (await loadReview(f.store, updateId))!)[0]!;

  it('are saved with the answer a person gave, and what it rests on', async () => {
    const record = await assess([
      { id: 'false-reactions', title: '', status: 'done', reference: 'Report FR-7' },
      { id: 'failure-warning', title: '', status: 'not-affected', reference: 'Interface review IR-40' },
    ]);
    expect(record.answers.checks).toEqual([
      { id: 'false-reactions', title: 'False reactions', status: 'done', reference: 'Report FR-7' },
      { id: 'failure-warning', title: 'Failure warning and switching off', status: 'not-affected', reference: 'Interface review IR-40' },
    ]);
    expect((await view()).attention.join()).not.toContain('Still to be checked');
  });

  it('stay open, and in sight, when they were left out of the request', async () => {
    const record = await assess([{ id: 'false-reactions', title: 'Something else', status: 'done', reference: 'Report FR-7' }]);
    expect(record.answers.checks).toEqual([
      { id: 'false-reactions', title: 'False reactions', status: 'done', reference: 'Report FR-7' },
      { id: 'failure-warning', title: 'Failure warning and switching off', status: 'open', reference: '' },
    ]);
    expect((await view()).attention).toContain('Still to be checked by a person: Failure warning and switching off.');
  });

  it('are none where the update does not touch braking', async () => {
    expect((await assess(undefined, 'U-101')).answers.checks).toBeUndefined();
  });

  it('are in the dossier with their documents', async () => {
    const record = await assess([{ id: 'false-reactions', title: '', status: 'done', reference: 'Report FR-7' }]);
    const { blocks } = toDossier({ record, catalog: SAMPLE_CATALOG, issueKey: 'KAN-2', summary: 'x', assumptions: [] });
    const table = blocks.find((b) => b.kind === 'table' && b.head[0] === 'Check');
    expect(table).toMatchObject({
      rows: [
        ['False reactions', 'Checked', 'Report FR-7'],
        ['Failure warning and switching off', 'Still open', '-'],
      ],
    });
  });

  it('need a document behind every answer but "open"', () => {
    const request = (check: object) =>
      parseAssessmentRequest({ updateId: 'U-102', revision: 2, evidence: 0, assumptions: 'sample-3', answers: { ...ANSWERS, checks: [check] } });
    expect(request({ id: 'false-reactions', title: 'False reactions', status: 'done', reference: ' ' })).toMatchObject({ ok: false, error: expect.stringContaining('False reactions') });
    expect(request({ id: 'false-reactions', title: 'False reactions', status: 'maybe', reference: 'x' })).toMatchObject({ ok: false });
    expect(request({ id: 'false-reactions', title: 'False reactions', status: 'open' })).toMatchObject({ ok: true, answers: { checks: [{ status: 'open', reference: '' }] } });
  });
});
