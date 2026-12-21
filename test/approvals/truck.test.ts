// A truck goes through everything a car does, under UN R131 instead of UN R152.

import { beforeEach, describe, expect, it } from 'vitest';
import { exampleTruck } from '../../src/approvals/example';
import { checkApproval, createApproval } from '../../src/approvals/setup';
import { importRuns } from '../../src/evidence/import';
import { csvLine, splitTable } from '../../src/evidence/table';
import { saveAssessment } from '../../src/records/assessment';
import { toDossier } from '../../src/records/dossier';
import { toRecordViews } from '../../src/records/record-view';
import { assessChange, explainCase, getUpdateEvidence } from '../../src/rovo/answers';
import { confirmTasks, TASKABLE } from '../../src/tasks/confirm';
import { createUpdate } from '../../src/updates/create';
import { loadReview } from '../../src/updates/review';
import { toApprovalView } from '../../src/view/approval-view';
import { toCaseDetails } from '../../src/view/case-detail';
import { notDecided } from '../../src/view/not-decided';
import { toTestPlan } from '../../src/view/test-plan';
import { toUpdateView } from '../../src/view/update-view';
import { PLAN, fakeDeps } from '../fakes/deps';

const TODAY = '2026-12-01';
const draft = exampleTruck();
const errorsOf = (over: object) => {
  const r = checkApproval({ ...draft, ...over }, TODAY);
  return r.ok ? [] : r.errors;
};

describe('the approval of a truck', () => {
  it('takes the example: 7 tests, 14 runs, every test complete, under UN R131', () => {
    const r = checkApproval(draft, TODAY);
    if (!r.ok) throw new Error(r.errors.join('\n'));
    expect(r.check).toEqual({ cases: 7, runs: 14, complete: 7, warnings: [] });
    expect(r.catalog.approval).toMatchObject({ regulation: 'UN R131', series: '02', supplement: 1, sourceRef: 'OJ L 2025/1329', maxDesignSpeed: 89 });
    expect(toApprovalView(r.catalog)).toMatchObject({ regulation: 'UN R131', category: 'heavy', groups: ['car-to-car', 'pedestrian'] });
  });

  it('needs the highest speed of the vehicle, because the tests end there', () => {
    for (const maxSpeed of ['', '40', '131', 'fast', '89.5']) {
      expect(errorsOf({ maxSpeed })).toContain('Give the highest speed of the vehicle in km/h, a whole number from 50 to 130. The tests of UN R131 end there.');
    }
  });

  it('has no bicycle tests', () => {
    expect(errorsOf({ groups: ['bicycle'] })).toContain('Choose at least one test group.');
    const affected = draft.software.replace('pedestrian,', 'bicycle,');
    expect(errorsOf({ software: affected })[0]).toContain('expected yes, no, or the test groups car, pedestrian, got "bicycle"');
  });

  it('can have the tests with the driver only as well', () => {
    const r = checkApproval({ ...draft, runningOrder: true }, TODAY);
    expect(r.ok && r.check).toMatchObject({ cases: 14, complete: 7 });
  });

  it('knows no car or van of the same name', () => {
    expect(errorsOf({ category: 'M9' })).toContain('Choose the vehicle category.');
  });
});

describe('an update of a truck', () => {
  let f: ReturnType<typeof fakeDeps>;
  let updateId = '';
  const review = async () => (await loadReview(f.store, updateId))!;

  beforeEach(async () => {
    f = fakeDeps();
    const made = await createApproval(f.deps, PLAN, draft, TODAY, null);
    if (!made.ok) throw new Error(made.errors.join('\n'));
    const { catalog } = (await f.store.getApproval(made.approvalId))!;
    const done = await createUpdate(f.deps, PLAN, catalog, { title: 'Brake later for cars', edits: { 'aeb.ttc_brake_s': 1.5 }, components: {}, retryOf: null });
    if (!done.ok) throw new Error(done.error);
    updateId = done.updateId;
  });

  it('is decided by the same rule: the pedestrian tests stay, the car tests go', async () => {
    const { result, input, catalog } = await review();
    const view = toUpdateView(result, input);
    expect(view.headline).toBe('2 of 7 tests still count: drive 10 new runs, not 14');
    expect(view.rows.map((r) => r.caseLabel)).toContain('Heavy vehicle: moving car, 89 km/h, fully loaded');
    expect(toTestPlan(result, input).blocks.map((b) => [b.title, b.runs])).toEqual([['Fully loaded, car-to-car tests', 10]]);
    expect(notDecided(catalog, input.revision.fromBuild, input.revision.toBuild).map((q) => q.why).join(' ')).toContain('UN R131 5.1.6, 6.10 and Annex 3');
  });

  it('says that more runs may be driven while a group has fewer than ten', async () => {
    const { result, input } = await review();
    const text = (runCounts: typeof result.runCounts) => toUpdateView({ ...result, runCounts }, input).failedRuns!;
    const more = 'With fewer than 10 runs in this group, more may be driven to reach 10 (footnote to 6.9.1 b).';
    expect(text({ pedestrian: { performed: 5, failed: 1 } })).toEqual({ aboveLimit: true, text: `1 of 5 pedestrian runs failed (20.0%). R131 6.9.1 allows at most 10%, resolved failures included. ${more}` });
    expect(text({ pedestrian: { performed: 10, failed: 1 } })).toMatchObject({ aboveLimit: false, text: expect.not.stringContaining('footnote') as string });
  });

  it('names UN R131 and its paragraphs everywhere, and never UN R152', async () => {
    const { buildId, revision } = (await review()).revision;
    const [header, ...rows] = splitTable(draft.runs)!;
    const row = (caseId: string, n: number, impact: string) => {
      const changed: Record<string, string> = { build: buildId, impact_kph: impact, date: TODAY, source: `TRUCK-NEW-${n}` };
      const cells = rows.find((r) => r[0] === caseId)!;
      return csvLine(cells.map((cell, i) => changed[header![i]!] ?? cell));
    };
    const { catalog } = await review();
    const added = await importRuns(f.deps, catalog, [csvLine(header!), row('r131-stat-mm-20', 1, '0'), row('r131-stat-mm-70', 2, '9')].join('\n'));
    expect(added).toMatchObject({ ok: true, imported: [{ failedChecks: [] }, { failedChecks: ['impact-speed'] }] });

    const r = await review();
    const view = toUpdateView(r.result, r.input);
    const details = toCaseDetails(r.result, r.input);
    expect(view.rows.find((x) => x.caseId === 'r131-stat-mm-20')!.why).toBe('Only one passing run matches the new build; R131 6.9 needs two.');
    expect(view.failedRuns!.text).toContain('R131 6.9.1 allows at most 10%');
    expect(details['r131-stat-mm-70']).toMatchObject({ regulation: 'UN R131', thirdAttempt: { rule: expect.stringContaining('R131 6.9:') as string } });
    const labels = details['r131-stat-mm-70']!.evidence.flatMap((e) => e.checks.map((c) => c.label));
    expect(labels).toContain('Emergency braking demand at least 4 m/s²');
    expect(labels).toContain('Activation across 10 km/h to the highest speed of the vehicle');

    await confirmTasks(f.deps, PLAN, { updateId, revision, caseIds: r.result.cases.filter((c) => TASKABLE.has(c.state)).map((c) => c.caseId) });
    const answers = {
      otherSystems: 'Steering reviewed separately.',
      changesFunctions: 'no' as const,
      changesApprovalParameter: 'yes' as const,
      changesInformationPackage: 'no' as const,
      rxswinAfter: 'R131-SAMPLE-0002',
      affectsType: 'yes' as const,
      approvalSought: 'yes' as const,
      rationale: 'The brake threshold is an approval-relevant value.',
      authorityStatus: 'not-notified' as const,
      authorityReference: '',
    };
    expect(await saveAssessment(f.deps, { updateId, revision, evidence: 2, assumptions: r.vector.assumptions, answers })).toMatchObject({ ok: true });
    const records = await f.store.listRecords(updateId);
    expect(records[0]!.vector.profile).toBe('UN R131, 02 series, Supplement 1 (OJ L 2025/1329)');
    const views = toRecordViews(records, await review());
    expect(views[0]!.attention.join(' ')).toContain('R131 7.1');

    const dossier = toDossier({ record: records[0]!, catalog: r.catalog, issueKey: r.update.issueKey, summary: r.update.summary, assumptions: [], signature: undefined });
    const everything = JSON.stringify([
      view,
      details,
      views,
      dossier,
      f.jira.issues.map((i) => i.fields),
      await getUpdateEvidence(f.deps, { update: updateId }),
      await explainCase(f.deps, { update: updateId, case: 'r131-stat-mm-70' }),
      await assessChange(f.deps, { change: 'brake threshold 1.4 s', approval: r.catalog.approval.id }),
    ]);
    expect(everything).toContain('UN R131');
    expect(everything.match(/.{60}R152.{40}/g) ?? []).toEqual([]);
  });
});
