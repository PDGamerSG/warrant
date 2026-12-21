import { describe, expect, it } from 'vitest';
import { recordResolution } from '../../src/evidence/resolve';
import { importRuns } from '../../src/evidence/import';
import { exampleFailedRow } from '../../src/evidence/run-row';
import { saveAssessment, type AssessmentAnswers } from '../../src/records/assessment';
import { sealed } from '../../src/records/seal';
import { canonicalJson, digestOf } from '../../src/records/digest';
import { toRecordViews } from '../../src/records/record-view';
import type { AssessmentRecord } from '../../src/records/types';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

const ANSWERS: AssessmentAnswers = {
  otherSystems: 'Infotainment and lane keeping were assessed in SUMS record 88.',
  changesFunctions: 'no',
  changesApprovalParameter: 'yes',
  changesInformationPackage: 'yes',
  rxswinAfter: 'R152-SAMPLE-0002',
  affectsType: 'yes',
  approvalSought: 'no',
  rationale: 'The brake threshold is an approval-relevant calibration value.',
  authorityStatus: 'not-notified',
  authorityReference: '',
  checks: [
    { id: 'false-reactions', title: 'False reactions', status: 'done', reference: 'FR-7' },
    { id: 'failure-warning', title: 'Failure warning and switching off', status: 'not-affected', reference: 'IR-40' },
  ],
};

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return f;
}

async function currentRequest(f: Awaited<ReturnType<typeof loaded>>) {
  const review = (await loadReview(f.store, 'U-102'))!;
  return { updateId: 'U-102', revision: review.vector.revision, evidence: review.vector.evidence, assumptions: review.vector.assumptions, answers: ANSWERS };
}

async function pasteFailure(f: Awaited<ReturnType<typeof loaded>>) {
  const review = (await loadReview(f.store, 'U-102'))!;
  const outcome = await importRuns(
    f.deps,
    SAMPLE_CATALOG,
    exampleFailedRow({
      buildId: review.revision.buildId,
      date: '2026-12-01',
      vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
      testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
    }),
  );
  if (!outcome.ok) throw new Error('the example row should import');
  return outcome.imported[0]!;
}

describe('canonical digest', () => {
  it('does not depend on key order', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, 2], c: null } })).toBe('{"a":{"c":null,"d":[1,2]},"b":1}');
    expect(digestOf({ b: 1, a: 2 })).toBe(digestOf({ a: 2, b: 1 }));
  });

  it('changes when any value changes', () => {
    expect(digestOf({ a: 1 })).not.toBe(digestOf({ a: 2 }));
    expect(digestOf({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('saving the manufacturer assessment', () => {
  it('stores the test states, the cited sources and the four answers', async () => {
    const f = await loaded();
    const saved = await saveAssessment(f.deps, await currentRequest(f));
    expect(saved).toMatchObject({ ok: true, record: { id: 'U-102-A1', revision: 2, supersedesId: null, reviewer: 'reviewer-1' } });
    const [record] = await f.store.listRecords('U-102');
    expect(record!.answers).toEqual(ANSWERS);
    expect(record!.snapshot.cases).toHaveLength(10);
    const exact = record!.snapshot.cases.find((c) => c.caseId === 'stat-mm-60')!;
    expect(exact.state).toBe('carried-forward');
    expect(exact.cited.map((c) => c.ref)).toEqual(['SAMPLE-LAB-0021', 'SAMPLE-LAB-0022']);
    expect(record!.snapshot.approval.rxswin).toBe('R152-SAMPLE-0001');
    expect(record!.digest).toBe(digestOf(sealed(record!)));
  });

  it('rejects an assessment of a revision that is no longer current', async () => {
    const f = await loaded();
    const request = await currentRequest(f);
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect(await saveAssessment(f.deps, request)).toMatchObject({ ok: false, stale: true });
    expect(await f.store.listRecords('U-102')).toHaveLength(0);
  });

  it('rejects an assessment made before the latest evidence arrived', async () => {
    const f = await loaded();
    const request = await currentRequest(f);
    await pasteFailure(f);
    expect(await saveAssessment(f.deps, request)).toMatchObject({ ok: false, stale: true });
    expect(await f.store.listRecords('U-102')).toHaveLength(0);
  });

  it('rejects an assessment when evidence arrives between evaluating and saving', async () => {
    const f = await loaded();
    const request = await currentRequest(f);
    const insert = f.store.insertRecord.bind(f.store);
    f.store.insertRecord = async (...args) => {
      await pasteFailure(f);
      return insert(...args);
    };
    expect(await saveAssessment(f.deps, request)).toMatchObject({ ok: false, stale: true });
    expect(await f.store.listRecords('U-102')).toHaveLength(0);
  });

  it('a later assessment supersedes the earlier one and leaves it unchanged', async () => {
    const f = await loaded();
    await saveAssessment(f.deps, await currentRequest(f));
    const before = (await f.store.listRecords('U-102'))[0]!;
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    const second = await saveAssessment(f.deps, await currentRequest(f));
    expect(second).toMatchObject({ ok: true, record: { id: 'U-102-A2', supersedesId: 'U-102-A1', revision: 3 } });
    expect((await f.store.listRecords('U-102'))[0]).toEqual(before);
  });

  it('refuses an update that is not loaded', async () => {
    const f = fakeDeps();
    const result = await saveAssessment(f.deps, { updateId: 'U-102', revision: 2, evidence: 0, assumptions: 'sample-2', answers: ANSWERS });
    expect(result).toMatchObject({ ok: false });
  });
});

describe('record history shown to the reviewer', () => {
  it('marks the latest record current while its inputs are current', async () => {
    const f = await loaded();
    await saveAssessment(f.deps, await currentRequest(f));
    const review = (await loadReview(f.store, 'U-102'))!;
    const [view] = toRecordViews(await f.store.listRecords('U-102'), review);
    expect(view).toMatchObject({ id: 'U-102-A1', status: 'current', digestVerified: true, summary: '5 of 10 tests still count' });
  });

  it('says why a record is out of date', async () => {
    const f = await loaded();
    await saveAssessment(f.deps, await currentRequest(f));
    const run = await pasteFailure(f);
    let review = (await loadReview(f.store, 'U-102'))!;
    expect(toRecordViews(await f.store.listRecords('U-102'), review)[0]).toMatchObject({
      status: 'out-of-date',
      statusText: 'Evidence was added after this assessment.',
    });
    await recordResolution(f.deps, SAMPLE_CATALOG, { runId: run.id, kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target drifted 0.4 m off line.' });
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    review = (await loadReview(f.store, 'U-102'))!;
    expect(toRecordViews(await f.store.listRecords('U-102'), review)[0]).toMatchObject({
      status: 'out-of-date',
      statusText: 'U-102 is now at revision 3.',
    });
  });

  it('shows newest first and marks the older one superseded', async () => {
    const f = await loaded();
    await saveAssessment(f.deps, await currentRequest(f));
    await saveAssessment(f.deps, await currentRequest(f));
    const review = (await loadReview(f.store, 'U-102'))!;
    const views = toRecordViews(await f.store.listRecords('U-102'), review);
    expect(views.map((v) => [v.id, v.status])).toEqual([
      ['U-102-A2', 'current'],
      ['U-102-A1', 'superseded'],
    ]);
  });

  it.each([
    ['a test', (r: AssessmentRecord) => (r.snapshot.cases[0]!.state = 'needs-evidence')],
    ['an answer', (r: AssessmentRecord) => (r.answers.affectsType = 'no')],
    ['the authority status', (r: AssessmentRecord) => (r.answers.authorityStatus = 'extension-granted')],
    ['the reviewer', (r: AssessmentRecord) => (r.reviewer = 'someone-else')],
    ['the time', (r: AssessmentRecord) => (r.savedAt = '2020-01-01T00:00:00.000Z')],
  ])('notices when %s was changed after saving', async (_name, change) => {
    const f = await loaded();
    await saveAssessment(f.deps, await currentRequest(f));
    const review = (await loadReview(f.store, 'U-102'))!;
    const [record] = await f.store.listRecords('U-102');
    expect(toRecordViews([record!], review)[0]!.digestVerified).toBe(true);
    change(record!);
    expect(toRecordViews([record!], review)[0]!.digestVerified).toBe(false);
  });
});

describe('what a saved assessment shows', () => {
  it('keeps the whole software configuration before and after, not only the change', async () => {
    const f = await loaded();
    await saveAssessment(f.deps, await currentRequest(f));
    const { update } = (await f.store.listRecords('U-102'))[0]!.snapshot;
    expect(update.purpose).toBe('AEB brake threshold change');
    expect(update.before.parameters['aeb.ttc_brake_s']).toBe(1.2);
    expect(update.after.parameters['aeb.ttc_brake_s']).toBe(1.1);
    expect(update.after.parameters['aeb.warn_lead_s']).toBe(2);
    expect(update.before.components).toEqual({ 'aeb-ctrl': '4.1.0', 'ivi-app': '9.0.0' });
  });

  it('keeps failures, how they were resolved and who stands behind an assumption', async () => {
    const f = await loaded();
    const run = await pasteFailure(f);
    await recordResolution(f.deps, SAMPLE_CATALOG, { runId: run.id, kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target drifted 0.4 m off line.' });
    await saveAssessment(f.deps, await currentRequest(f));
    const { snapshot } = (await f.store.listRecords('U-102'))[0]!;
    expect(snapshot.cases.find((c) => c.caseId === 'stat-mm-40')!.failures).toEqual([
      {
        id: run.id,
        ref: run.ref,
        resolution: { kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target drifted 0.4 m off line.', reviewer: 'reviewer-1' },
      },
    ]);
    expect(snapshot.runCounts).toEqual({ car: { performed: 24, failed: 1 } });
    expect(snapshot.cases.find((c) => c.caseId === 'stat-mm-20')!.assumption).toMatchObject({ id: 'EQ-1', reviewer: 'Validation lead (sample)', basis: expect.stringContaining('CS-14') });
  });

  it('points out what the answers leave open or contradict', async () => {
    const attention = async (patch: Partial<AssessmentAnswers>) => {
      const f = await loaded();
      const request = await currentRequest(f);
      await saveAssessment(f.deps, { ...request, answers: { ...ANSWERS, ...patch } });
      const review = (await loadReview(f.store, 'U-102'))!;
      return toRecordViews(await f.store.listRecords('U-102'), review)[0]!.attention;
    };
    const runs = '5 tests still need 9 new runs.';
    expect(await attention({ approvalSought: 'yes', authorityStatus: 'notified-pending' })).toEqual([runs]);
    expect(await attention({})).toEqual([
      runs,
      'The change affects the approved type, but no notification is recorded (R152 7.1).',
      'An approval parameter changes, but approval was not sought.',
    ]);
    expect(await attention({ authorityStatus: 'extension-granted', authorityReference: 'KBA-1' })).toContain(
      'An extension is recorded, but approval was not sought.',
    );
    expect(await attention({ affectsType: 'no', approvalSought: 'yes', authorityStatus: 'notified-pending' })).toContain(
      'An approval parameter changes, but the approved type is said to be unaffected.',
    );
  });
});

describe('a saved record in words', () => {
  it('names changed values and software by their labels and units', async () => {
    const f = await loaded();
    await saveAssessment(f.deps, await currentRequest(f));
    const review = (await loadReview(f.store, 'U-102'))!;
    const [view] = toRecordViews(await f.store.listRecords('U-102'), review);
    expect(view!.scope.changes).toContain('Brake threshold: 1.2 s to 1.1 s');
    expect(view!.scope.changes.join(' ')).not.toContain('aeb.');
  });
});
