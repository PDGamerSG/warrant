// The numbers in JUDGES.md, walked through in order on the same logic the app runs.

import { describe, expect, it } from 'vitest';
import { attachSheet, readResultFile, resultFiles } from '../src/evidence/files';
import { attachAssessment, attachDossier } from '../src/records/post';
import { approvalRegister } from '../src/view/register-view';
import { toWaysView } from '../src/view/ways-view';
import { exampleApproval, exampleTruck } from '../src/approvals/example';
import { createApproval } from '../src/approvals/setup';
import { runsNeeded } from '../src/engine/effort';
import { importRuns } from '../src/evidence/import';
import { exampleFailedRow, exampleOldSoftwareRow } from '../src/evidence/run-row';
import { recordResolution } from '../src/evidence/resolve';
import { saveAssessment } from '../src/records/assessment';
import { toRecordViews } from '../src/records/record-view';
import { previewChange } from '../src/rovo/answers';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG } from '../src/sample/aeb-sample';
import { loadSample } from '../src/sample/loader';
import { loadSampleRequest, sampleRequest } from '../src/sample/request';
import { convertTable, exampleLabTable, labHeader, suggestMatch } from '../src/evidence/lab-table';
import { signAssessment } from '../src/records/sign';
import { jiraWork } from '../src/updates/jira-work';
import { confirmTasks, TASKABLE } from '../src/tasks/confirm';
import { createUpdate } from '../src/updates/create';
import { fleetCheck } from '../src/updates/fleet';
import { checkRelease } from '../src/updates/release';
import { loadReview } from '../src/updates/review';
import { saveRevision } from '../src/updates/revisions';
import { readWorkItem, trackWorkItem, tryChange } from '../src/updates/work-item';
import { editableParameters } from '../src/view/edits';
import { segmentFor, toMapView } from '../src/view/map-view';
import { toTestPlan } from '../src/view/test-plan';
import { toUpdateView } from '../src/view/update-view';
import { PLAN, fakeDeps } from './fakes/deps';

describe('the judge path', () => {
  it('gives the numbers the guide promises', async () => {
    const { store, jira, deps } = fakeDeps();
    const review = async (id = 'U-102') => (await loadReview(store, id))!;
    const stateOf = async (caseId: string) => (await review()).result.cases.find((c) => c.caseId === caseId)!;
    const taskable = async () => (await review()).result.cases.filter((c) => TASKABLE.has(c.state)).map((c) => c.caseId);

    // 1. Set up
    await loadSample(deps, PLAN);
    await loadSampleRequest(deps, PLAN);
    expect(jira.issues).toHaveLength(3);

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

    // 4. Start from a work item
    const { issueKey } = (await sampleRequest(deps))!;
    const request = jira.byKey(issueKey);
    expect((await jiraWork(deps, null)).requests).toMatchObject([{ issueKey, summary: 'Warn the driver earlier in city traffic', answer: { kept: 10, runsNeeded: 0 } }]);
    const read = await readWorkItem(deps, request.key);
    if (!read.ok) throw new Error(read.error);
    expect(read.read).toMatchObject({ changes: [{ label: 'Warning lead time', approved: 2, to: 2.2 }], unclear: [], warnings: ['The text speaks of city traffic. The answer is for a change that always applies.'] });
    const change = { parameters: { 'aeb.warn_lead_s': 2.2 }, components: {} };
    expect(await tryChange(deps, SAMPLE_CATALOG, change)).toMatchObject({ headline: 'All 10 tests still count', assumed: 10 });
    expect(await trackWorkItem(deps, SAMPLE_CATALOG, { issue: request, change })).toMatchObject({ updateId: 'U-103', issueKey: request.key });
    expect((await review('U-103')).result.counts['carried-forward-under-assumption']).toBe(10);
    const release = await checkRelease(deps, ['U-102', 'U-103']);
    expect(release.ok && release.release.together).toMatchObject({ kept: 0, total: 10, runsNeeded: 20, lost: { length: 5 } });
    const u102 = (await store.getUpdate('U-102'))!;
    for (const key of [issueKey, u102.issueKey]) jira.byKey(key).fields.fixVersions = [{ id: '1', name: '2027.01' }];
    expect((await jiraWork(deps, null)).releases).toMatchObject([{ name: '2027.01', approvals: [{ updateIds: ['U-102', 'U-103'], kept: 0, runsNeeded: 20, lost: 5 }], notAssessed: [] }]);

    // 7, before anything was added: the work item assigned to the agent.
    const later = { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} };
    expect(await tryChange(deps, SAMPLE_CATALOG, later)).toMatchObject({ kept: 5, total: 10, runsNeeded: 9 });

    // 6. Act on it
    const before = jira.issues.length;
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: await taskable() });
    expect(jira.issues).toHaveLength(before + 5);
    expect(toWaysView((await review()).input, (await review()).result).studies).toMatchObject([{ runsSaved: 9, cases: { length: 5 } }]);
    expect(await attachSheet(deps, 'U-102')).toMatchObject({ ok: true, name: 'U-102-r2-lab-sheet.csv' });
    const [sheet] = await resultFiles(deps, 'U-102');
    const taken = await readResultFile(deps, 'U-102', sheet!.id);
    expect(taken.ok && taken.text.trim().split('\n')).toHaveLength(10);

    const table = exampleLabTable({ buildId: first.revision.buildId, date: '2026-12-01' });
    const match = suggestMatch(labHeader(table)!.header, { variant: SAMPLE_APPROVAL.vehicleVariant, test_plan: SAMPLE_APPROVAL.testPlanRevision });
    expect(await importRuns(deps, SAMPLE_CATALOG, convertTable(table, match, SAMPLE_APPROVAL.cases).text)).toMatchObject({ ok: true, imported: { length: 1 } });
    expect((await stateOf('stat-ro-60')).state).toBe('carried-forward');
    expect(toUpdateView((await review()).result, (await review()).input).headline).toBe('6 of 10 tests still count: drive 8 new runs, not 20');

    // The run from a car that was not updated is stopped, and changes nothing.
    const sample = { buildId: first.revision.buildId, date: '2026-12-01', vehicleVariant: SAMPLE_APPROVAL.vehicleVariant, testPlanRevision: SAMPLE_APPROVAL.testPlanRevision };
    expect(await importRuns(deps, SAMPLE_CATALOG, exampleOldSoftwareRow(sample))).toMatchObject({ ok: false, doubts: [{ what: 'Braking began', measured: '1.21 s', named: '1.1 s', approved: '1.2 s' }] });
    expect(runsNeeded((await review()).result.cases)).toBe(8);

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
    expect(runsNeeded((await review()).result.cases)).toBe(10);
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
    expect(await saveAssessment(deps, { updateId: 'U-102', revision: 2, evidence: 3, assumptions: 'sample-2', answers })).toMatchObject({ ok: true });
    expect((await approvalRegister(deps, SAMPLE_CATALOG)).map((r) => [r.rxswin, r.source])).toEqual([
      ['R152-SAMPLE-0001', 'Approval'],
      ['R152-SAMPLE-0002', 'U-102-A1'],
    ]);
    const [saved] = await store.listRecords('U-102');
    expect(toRecordViews([saved!], await review())[0]!.attention.join(' ')).toContain('Still to be checked by a person');
    expect(await signAssessment(deps, { updateId: 'U-102', recordId: 'U-102-A1', digest: saved!.digest, decision: 'agreed', note: '' })).toMatchObject({ ok: false, error: expect.stringContaining('Someone else') });
    expect(await attachAssessment(deps, 'U-102', 'U-102-A1')).toMatchObject({ ok: true, name: 'U-102-A1.json' });
    expect(await attachDossier(deps, 'U-102', 'U-102-A1')).toMatchObject({ ok: true, name: 'U-102-A1-dossier.pdf' });
    expect(await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } })).toEqual({ ok: true, revision: 3 });
    expect(toRecordViews(await store.listRecords('U-102'), await review())[0]!.status).toBe('out-of-date');

    // 7. Ask Rovo
    expect(await tryChange(deps, SAMPLE_CATALOG, later)).toMatchObject({ runsNeeded: 10 });
    expect(await previewChange(deps, { update: 'U-102', value: '1.15 s' })).toMatchObject({
      supportedCases: { preview: 5 },
      newRunsNeeded: { preview: 10 },
    });

    // 8. Your own approval
    const van = await createApproval(deps, PLAN, exampleApproval(), '2026-12-19', null);
    if (!van.ok) throw new Error(van.errors.join(' '));
    expect(van.check).toEqual({ cases: 22, runs: 44, complete: 22, warnings: [] });
    const { catalog } = (await store.getApproval(van.approvalId))!;
    expect(catalog.parameters.find((p) => p.label === 'Brake threshold, crossing')!.key).toBe('aeb.crossing_ttc_s');
    const crossing = await createUpdate(deps, PLAN, catalog, { title: 'Earlier crossing brake', edits: { 'aeb.crossing_ttc_s': 1.1 }, components: {}, retryOf: null });
    if (!crossing.ok) throw new Error(crossing.error);
    const own = await review(crossing.updateId);
    expect(toUpdateView(own.result, own.input).headline).toBe('10 of 22 tests still count: drive 24 new runs, not 44');
    expect(toTestPlan(own.result, own.input).runs).toBe(24);
    // The same change on every vehicle: fine on the car, 44 runs on the van.
    expect(await fleetCheck(deps, SAMPLE_CATALOG, { parameters: { 'aeb.warn_lead_s': 2.4 }, components: {} })).toMatchObject([
      { approvalId: van.approvalId, answer: { kept: 0, total: 22, runsNeeded: 44 } },
    ]);
    expect((await tryChange(deps, SAMPLE_CATALOG, { parameters: { 'aeb.warn_lead_s': 2.4 }, components: {} })).kept).toBe(10);

    const truck = await createApproval(deps, PLAN, exampleTruck(), '2026-12-19', null);
    if (!truck.ok) throw new Error(truck.errors.join(' '));
    expect(truck.check).toMatchObject({ cases: 7, complete: 7 });
    const heavy = (await store.getApproval(truck.approvalId))!.catalog;
    expect(await tryChange(deps, heavy, { parameters: { 'aeb.ttc_brake_s': 1.5 }, components: {} })).toMatchObject({ kept: 2, total: 7, runsNeeded: 10 });
  });
});
