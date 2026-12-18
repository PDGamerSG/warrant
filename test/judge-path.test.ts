// The numbers in JUDGES.md, walked through in order on the same logic the app runs.

import { describe, expect, it } from 'vitest';
import { runsNeeded } from '../src/engine/effort';
import { importRun } from '../src/evidence/import';
import { exampleFailedRow } from '../src/evidence/run-row';
import { saveAssessment } from '../src/records/assessment';
import { toRecordViews } from '../src/records/record-view';
import { previewChange } from '../src/rovo/answers';
import { SAMPLE_APPROVAL } from '../src/sample/aeb-sample';
import { loadSample } from '../src/sample/loader';
import { confirmTasks, TASKABLE } from '../src/tasks/confirm';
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

    // 3. Move the value
    const map = toMapView(first.input, editableParameters(first.input.revision.fromBuild, first.input.revision.toBuild)[0]!);
    expect(segmentFor(map, 0.9)).toMatchObject({ supported: 0, runsNeeded: 20 });
    expect(map.fewestText).toContain('exactly 1.1 s');

    // 4. Act on it
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: await taskable() });
    expect(jira.issues).toHaveLength(2 + 5);
    expect(await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } })).toEqual({ ok: true, revision: 3 });
    const again = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 3, caseIds: await taskable() });
    if (!again.ok) throw new Error(again.error);
    expect(again.outcomes.filter((o) => o.outcome === 'retargeted')).toHaveLength(5);
    expect(again.outcomes.filter((o) => o.outcome === 'created')).toHaveLength(5);

    const answers = {
      otherSystems: 'Lane keeping reviewed separately.',
      changesFunctions: 'no' as const,
      changesApprovalParameter: 'no' as const,
      changesInformationPackage: 'no' as const,
      rxswinAfter: 'R152-SAMPLE-0001',
      affectsType: 'yes' as const,
      approvalSought: 'yes' as const,
      rationale: 'The brake threshold is an approval-relevant value.',
      authorityStatus: 'notified-pending' as const,
      authorityReference: '',
    };
    expect(await saveAssessment(deps, { updateId: 'U-102', revision: 3, evidence: 0, answers })).toMatchObject({ ok: true });

    const failed = await importRun(
      deps,
      exampleFailedRow({
        buildId: (await review()).revision.buildId,
        date: '2026-12-01',
        vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
        testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
      }),
    );
    expect(failed.ok).toBe(true);
    expect((await stateOf('stat-mm-40')).state).toBe('on-hold');
    expect(toRecordViews(await store.listRecords('U-102'), (await review()).vector)[0]!.status).toBe('out-of-date');

    // 5. Ask Rovo
    expect(await previewChange(deps, { update: 'U-102', value: '1.15 s' })).toMatchObject({
      supportedCases: { preview: 5 },
      newRunsNeeded: { preview: 10 },
    });
  });
});
