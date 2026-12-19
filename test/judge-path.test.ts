// The numbers in JUDGES.md, walked through in order on the same logic the app runs.

import { describe, expect, it } from 'vitest';
import { runsNeeded } from '../src/engine/effort';
import { importRuns } from '../src/evidence/import';
import { exampleFailedRow } from '../src/evidence/run-row';
import { recordResolution } from '../src/evidence/resolve';
import { saveAssessment } from '../src/records/assessment';
import { toRecordViews } from '../src/records/record-view';
import { previewChange } from '../src/rovo/answers';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG } from '../src/sample/aeb-sample';
import { loadSample } from '../src/sample/loader';
import { confirmTasks, TASKABLE } from '../src/tasks/confirm';
import { createUpdate } from '../src/updates/create';
import { loadReview } from '../src/updates/review';
import { saveRevision } from '../src/updates/revisions';
import { editableParameters } from '../src/view/edits';
import { segmentFor, toMapView } from '../src/view/map-view';
import { PLAN, fakeDeps } from './fakes/deps';

describe('the judge path', () => {
  it('gives the numbers the guide promises', async () => {
    const { store, jira, deps } = fakeDeps();
    const review = async (id = 'U-102') => (await loadReview(store, id))!;
    const stateOf = async (caseId: string) => (await review()).result.cases.find((c) => c.caseId === caseId)!;
    const taskable = async () => (await review()).result.cases.filter((c) => TASKABLE.has(c.state)).map((c) => c.caseId);

    // 1. Set up
    await loadSample(deps, PLAN);
    expect(jira.issues).toHaveLength(2);

    // 2. The question
    const first = await review();
    expect(first.result.counts).toMatchObject({
      'carried-forward': 1,
      'carried-forward-under-assumption': 4,
      'needs-evidence': 5,
    });
    expect(runsNeeded(first.result.cases)).toBe(9);
    expect((await stateOf('stat-mm-60')).state).toBe('carried-forward');
    expect(await stateOf('stat-ro-60')).toMatchObject({ state: 'needs-evidence', reason: 'second-run-needed' });
    expect((await review('U-101')).result.counts['carried-forward']).toBe(10);

    expect((await review()).result.runCounts).toEqual({ car: { performed: 23, failed: 0 } });

    // 3. Try other values
    const values = (r: Awaited<ReturnType<typeof review>>) => editableParameters(r.catalog.parameters, r.input.revision.fromBuild, r.input.revision.toBuild);
    const [brake, warning] = values(first);
    expect([brake!.label, warning!.label]).toEqual(['Brake threshold', 'Warning lead time']);
    expect(segmentFor(toMapView(first.input, brake!), 0.9)).toMatchObject({ supported: 0, runsNeeded: 20 });
    expect(segmentFor(toMapView(first.input, warning!), 2.2)).toMatchObject({ supported: 0 });
    expect(await createUpdate(deps, PLAN, SAMPLE_CATALOG, { title: 'Earlier warning', edits: { 'aeb.warn_lead_s': 2.2 }, components: {}, retryOf: null })).toMatchObject({
      updateId: 'U-103',
    });
    expect((await review('U-103')).result.counts['carried-forward-under-assumption']).toBe(10);

    // 4. Act on it
    const before = jira.issues.length;
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: await taskable() });
    expect(jira.issues).toHaveLength(before + 5);

    const failed = await importRuns(
      deps,
      SAMPLE_CATALOG,
      exampleFailedRow({
        buildId: first.revision.buildId,
        date: '2026-12-01',
        vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
        testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
      }),
    );
    if (!failed.ok) throw new Error('the sample row should import');
    expect((await stateOf('stat-mm-40')).state).toBe('on-hold');
    expect(runsNeeded((await review()).result.cases)).toBe(11);
    await recordResolution(deps, SAMPLE_CATALOG, { runId: failed.imported[0]!.id, kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target drifted before the run.' });
    expect(await stateOf('stat-mm-40')).toMatchObject({ state: 'needs-evidence', reason: 'failed-on-new-values', runsNeeded: 2 });

    const answers = {
      otherSystems: 'Lane keeping reviewed separately.',
      changesFunctions: 'no' as const,
      changesApprovalParameter: 'yes' as const,
      changesInformationPackage: 'yes' as const,
      rxswinAfter: 'R152-SAMPLE-0002',
      affectsType: 'yes' as const,
      approvalSought: 'yes' as const,
      rationale: 'The brake threshold is an approval-relevant value.',
      authorityStatus: 'notified-pending' as const,
      authorityReference: '',
    };
    expect(await saveAssessment(deps, { updateId: 'U-102', revision: 2, evidence: 2, assumptions: 'sample-2', answers })).toMatchObject({ ok: true });
    expect(await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } })).toEqual({ ok: true, revision: 3 });
    expect(toRecordViews(await store.listRecords('U-102'), await review())[0]!.status).toBe('out-of-date');

    // 5. Ask Rovo
    expect(await previewChange(deps, { update: 'U-102', value: '1.15 s' })).toMatchObject({
      supportedCases: { preview: 5 },
      newRunsNeeded: { preview: 10 },
    });
  });
});
