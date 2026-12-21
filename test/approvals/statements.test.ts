// "Nothing else in braking changed": a named person's word on a new version of a component.

import { beforeEach, describe, expect, it } from 'vitest';
import { addStatement } from '../../src/approvals/statements';
import { withdrawAssumption } from '../../src/approvals/assumptions';
import { saveAssessment } from '../../src/records/assessment';
import { toDossier } from '../../src/records/dossier';
import { toRecordViews } from '../../src/records/record-view';
import { getUpdateEvidence } from '../../src/rovo/answers';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { assumptionImpact } from '../../src/updates/assumption-impact';
import { createUpdate } from '../../src/updates/create';
import { loadReview } from '../../src/updates/review';
import { toHistory } from '../../src/view/history';
import { toUpdateView } from '../../src/view/update-view';
import { PLAN, fakeDeps } from '../fakes/deps';

describe('a statement about a new version', () => {
  let f: ReturnType<typeof fakeDeps>;
  let id = '';
  const review = async () => (await loadReview(f.store, id, {}, '2026-12-01'))!;
  const view = async () => {
    const r = await review();
    return toUpdateView(r.result, r.input);
  };
  const state = (over: object = {}) => addStatement(f.deps, SAMPLE_CATALOG, { component: 'aeb-ctrl', to: '4.1.1', basis: 'Release note RN-7: only the threshold and logging changed.', ...over });

  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
    const made = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title: 'Brake later', edits: { 'aeb.ttc_brake_s': 1.1 }, components: { 'aeb-ctrl': '4.1.1' }, retryOf: null });
    if (!made.ok) throw new Error(made.error);
    id = made.updateId;
  });

  it('gives back the tests that a new version number alone had cost', async () => {
    expect(await view()).toMatchObject({
      headline: 'No test still counts: drive all 20 runs again',
      openVersions: [{ component: 'aeb-ctrl', label: 'Braking controller', from: '4.1.0', to: '4.1.1' }],
    });
    expect(await state()).toEqual({ ok: true, id: 'VS-101' });
    const now = await view();
    // The changed threshold is judged as on any other update: 5 tests, 4 of them by assumption.
    expect(now).toMatchObject({ headline: '5 of 10 tests still count: drive 9 new runs, not 20', openVersions: [] });
    expect(now.declarations).toEqual([
      {
        item: 'Braking controller 4.1.0 to 4.1.1',
        says: 'stated to change nothing else in braking',
        by: 'reviewer-1',
        byAccount: true,
        date: '2026-12-01',
        basis: 'Release note RN-7: only the threshold and logging changed.',
      },
    ]);
  });

  it('is refused without a basis, for the same version, twice, and for a part that does not touch braking', async () => {
    expect(await state({ basis: 'fine' })).toEqual({ ok: false, error: 'Say what the statement rests on, such as a release note or a comparison of the code.' });
    expect(await state({ to: '4.1.0' })).toEqual({ ok: false, error: 'Braking controller 4.1.0 is the approved version.' });
    expect(await state({ to: 'new version' })).toMatchObject({ ok: false });
    expect(await state({ component: 'ivi-app' })).toMatchObject({ ok: false });
    await state();
    expect(await state()).toEqual({ ok: false, error: 'Someone has stated this already.' });
  });

  it('makes a saved assessment out of date, is named in the next one and in the dossier', async () => {
    const answers = {
      otherSystems: 'None.', changesFunctions: 'no' as const, changesApprovalParameter: 'yes' as const, changesInformationPackage: 'no' as const, rxswinAfter: 'R152-SAMPLE-0002',
      affectsType: 'yes' as const, approvalSought: 'yes' as const, rationale: 'Threshold.', authorityStatus: 'notified-pending' as const, authorityReference: '',
    };
    const save = async () => {
      const { vector } = await review();
      return saveAssessment(f.deps, { updateId: id, revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers });
    };
    expect(await save()).toMatchObject({ ok: true });
    await state();
    expect(toRecordViews(await f.store.listRecords(id), await review())[0]!.status).toBe('out-of-date');
    expect(await save()).toMatchObject({ ok: true });
    const record = (await f.store.listRecords(id)).at(-1)!;
    expect(record.snapshot.statements).toMatchObject([{ id: 'VS-101', component: 'aeb-ctrl', from: '4.1.0', to: '4.1.1' }]);
    const { catalog, update } = await review();
    const dossier = JSON.stringify(toDossier({ record, catalog, issueKey: update.issueKey, summary: update.summary, assumptions: [], signature: undefined }));
    expect(dossier).toContain('Braking controller 4.1.0 to 4.1.1: a reviewer named in Warrant stated on 2026-12-01 that nothing else in braking changed (VS-101). Release note RN-7');
  });

  it('says what it carries before it is withdrawn, and gives the tests up again after', async () => {
    await state();
    expect(await assumptionImpact(f.deps, SAMPLE_CATALOG, 'VS-101')).toMatchObject({ ok: true, updates: [{ updateId: id, testsLost: 5, runsNow: 9, runsWithout: 20 }] });
    expect(await withdrawAssumption(f.deps, SAMPLE_CATALOG, { assumptionId: 'VS-101', reason: 'A second change was found.' })).toEqual({ ok: true, id: 'VS-101' });
    expect((await view()).openVersions).toHaveLength(1);
    const lines = toHistory(await f.store.listHistory(id, 'sample-approval', 0, 20), SAMPLE_CATALOG).map((l) => l.text);
    expect(lines).toContain('Stated that braking controller 4.1.1 changes nothing else in braking (VS-101).');
    expect(lines).toContain('Withdrew VS-101: A second change was found.');
  });

  it('is asked for by the agent, and named by it once it is there', async () => {
    expect(await getUpdateEvidence(f.deps, { update: id })).toMatchObject({
      newVersionsNobodyDescribed: ['Braking controller 4.1.0 to 4.1.1: no earlier run counts until an engineer states on the Warrant page that nothing else in braking changed.'],
    });
    await state();
    expect(await getUpdateEvidence(f.deps, { update: id })).toMatchObject({ supportedCases: 5, declarations: [expect.stringContaining('stated to change nothing else in braking') as string] });
  });

  it('is changed only by someone who may change the approval', async () => {
    f.jira.readOnly.add((await f.store.getUpdate('U-101'))!.issueId);
    expect(await state()).toMatchObject({ ok: false, error: expect.stringContaining('U-101') as string });
  });
});
