import { describe, expect, it } from 'vitest';
import { importRuns } from '../../src/evidence/import';
import { recordResolution } from '../../src/evidence/resolve';
import { exampleFailedRow } from '../../src/evidence/run-row';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

const TODAY = '2026-12-01';

const example = (buildId: string, over: Partial<{ source: string }> = {}) => {
  const text = exampleFailedRow({
    buildId,
    date: TODAY,
    vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
    testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
  });
  return over.source ? text.replace(/SAMPLE-LAB-\d+/, over.source) : text;
};

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const review = await loadReview(f.store, 'U-102');
  return { ...f, buildId: review!.revision.buildId };
}

const caseState = async (store: Parameters<typeof loadReview>[0], caseId: string) =>
  (await loadReview(store, 'U-102'))!.result.cases.find((c) => c.caseId === caseId)!;

describe('importing a pasted run', () => {
  it('stores a failed run on the current build and puts the case on hold', async () => {
    const { store, deps, buildId } = await loaded();
    const outcome = await importRuns(deps, SAMPLE_CATALOG, example(buildId));
    expect(outcome).toEqual({
      ok: true,
      imported: [{ id: 'run-SAMPLE-LAB-1003', caseId: 'stat-mm-40', buildId, ref: 'SAMPLE-LAB-1003', failedChecks: ['impact-speed'], setAside: false }],
      alreadyThere: [],
    });
    const mm40 = await caseState(store, 'stat-mm-40');
    expect(mm40.state).toBe('on-hold');
    expect(mm40.citedEvidence).toEqual(['run-SAMPLE-LAB-1003']);
    // The older passes are still there; the failure decides.
    expect(mm40.considered.filter((e) => e.passed)).toHaveLength(2);
    expect(store.auditLog.at(-1)).toMatchObject({ action: 'results-added', subject: 'U-102', updateId: 'U-102', actor: 'reviewer-1' });
  });

  it('says when a run was driven outside the test conditions, because it will never count', async () => {
    const { store, deps, buildId } = await loaded();
    const before = await caseState(store, 'stat-mm-40');
    const wet = example(buildId).replace(/\bdry\b/, 'wet');
    expect(wet).not.toBe(example(buildId));
    expect(await importRuns(deps, SAMPLE_CATALOG, wet)).toMatchObject({ ok: true, imported: [{ setAside: true }] });
    expect((await caseState(store, 'stat-mm-40')).state).toBe(before.state);
  });

  it('takes a run of this morning from a team ahead of UTC', async () => {
    const { deps, buildId } = await loaded();
    const next = new Date(deps.nowMs() + 86_400_000).toISOString().slice(0, 10);
    const evening = { ...deps, nowMs: () => Date.parse(`${next}T00:00:00Z`) - 3_600_000 };
    expect(await importRuns(evening, SAMPLE_CATALOG, example(buildId).replaceAll(TODAY, next))).toMatchObject({ ok: true });
    const dayAfter = new Date(Date.parse(next) + 86_400_000).toISOString().slice(0, 10);
    expect(await importRuns(evening, SAMPLE_CATALOG, example(buildId, { source: 'SAMPLE-LAB-1004' }).replaceAll(TODAY, dayAfter))).toMatchObject({ ok: false });
  });

  it('imports the same row once', async () => {
    const { store, deps, buildId } = await loaded();
    await importRuns(deps, SAMPLE_CATALOG, example(buildId));
    const again = await importRuns(deps, SAMPLE_CATALOG, example(buildId));
    expect(again).toEqual({ ok: true, imported: [], alreadyThere: ['SAMPLE-LAB-1003'] });
    expect(await store.listRuns('sample-approval')).toHaveLength(1);
  });

  it('refuses a lab reference the sample approval already holds', async () => {
    const { deps, buildId } = await loaded();
    const outcome = await importRuns(deps, SAMPLE_CATALOG, example(buildId, { source: 'SAMPLE-LAB-0001' }));
    expect(outcome).toEqual({ ok: true, imported: [], alreadyThere: ['SAMPLE-LAB-0001'] });
  });

  it('passes format errors through and stores nothing', async () => {
    const { store, deps } = await loaded();
    const outcome = await importRuns(deps, SAMPLE_CATALOG, example('B-unknown'));
    expect(outcome).toEqual({ ok: false, errors: ['build: B-unknown is not a build Warrant knows.'] });
    expect(await store.listRuns('sample-approval')).toHaveLength(0);
  });

  it('accepts runs on builds of earlier revisions, which a later revision still sees', async () => {
    const { store, deps, buildId } = await loaded();
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect((await importRuns(deps, SAMPLE_CATALOG, example(buildId))).ok).toBe(true);
    const mm40 = await caseState(store, 'stat-mm-40');
    // The run was on 1.1 s; the revision is 0.9 s, so the failure is history and does not hold the case.
    expect(mm40.state).toBe('needs-evidence');
    expect(mm40.considered.map((e) => e.id)).toContain('run-SAMPLE-LAB-1003');
  });
});

describe('pasting many results at once', () => {
  it('keeps their order, adds the new ones and names the ones it had', async () => {
    const { store, deps, buildId } = await loaded();
    const [header, row] = example(buildId).split('\n') as [string, string];
    const named = (n: number) => row.replace(/SAMPLE-LAB-\d+/, `LAB-${String(n).padStart(3, '0')}`);
    await importRuns(deps, SAMPLE_CATALOG, [header, named(2)].join('\n'));
    const outcome = await importRuns(deps, SAMPLE_CATALOG, [header, ...Array.from({ length: 12 }, (_, i) => named(i + 1))].join('\n'));
    expect(outcome.ok && [outcome.imported.length, outcome.alreadyThere]).toEqual([11, ['LAB-002']]);
    expect((await store.listRuns('sample-approval')).map((r) => r.source.ref).slice(0, 4)).toEqual(['LAB-002', 'LAB-001', 'LAB-003', 'LAB-004']);
    expect(store.auditLog.filter((e) => e.action === 'results-added')).toHaveLength(2);
  });

  it('stores nothing when one row is wrong', async () => {
    const { store, deps, buildId } = await loaded();
    const [header, row] = example(buildId).split('\n') as [string, string];
    const outcome = await importRuns(deps, SAMPLE_CATALOG, [header, row, row.replace('stat-mm-40', 'stat-mm-99')].join('\n'));
    expect(outcome).toEqual({ ok: false, errors: ['Row 2, case: stat-mm-99 is not a test of this approval.'] });
    expect(await store.listRuns('sample-approval')).toHaveLength(0);
  });
});

describe('resolving a failed run', () => {
  it('releases the hold, and the case then needs two runs of its own', async () => {
    const { store, deps, buildId } = await loaded();
    await importRuns(deps, SAMPLE_CATALOG, example(buildId));
    const outcome = await recordResolution(deps, SAMPLE_CATALOG, {
      runId: 'run-SAMPLE-LAB-1003',
      kind: 'setup-fault', technicalServiceRef: 'TS-2026-014',
      note: 'Soft target shifted 0.4 m before the run; root cause logged with the Technical Service.',
    });
    expect(outcome).toMatchObject({ ok: true, resolution: { id: 'res-SAMPLE-LAB-1003', evidenceId: 'run-SAMPLE-LAB-1003', reviewer: 'reviewer-1' } });
    // EQ-1 carried the case until a run at 1.1 s itself failed.
    const mm40 = await caseState(store, 'stat-mm-40');
    expect(mm40).toMatchObject({ state: 'needs-evidence', reason: 'failed-on-new-values', runsNeeded: 2 });
    expect(store.auditLog.at(-1)).toMatchObject({ action: 'resolution-recorded', subject: 'run-SAMPLE-LAB-1003' });
  });

  it('keeps the first resolution; a second one is refused', async () => {
    const { deps, buildId } = await loaded();
    await importRuns(deps, SAMPLE_CATALOG, example(buildId));
    const request = { runId: 'run-SAMPLE-LAB-1003', kind: 'setup-fault' as const, technicalServiceRef: 'TS-2026-014', note: 'Target shifted before the run.' };
    await recordResolution(deps, SAMPLE_CATALOG, request);
    expect(await recordResolution(deps, SAMPLE_CATALOG, { ...request, kind: 'accepted-explanation' })).toEqual({
      ok: false,
      error: 'SAMPLE-LAB-1003 already has a resolution. Resolutions cannot be changed.',
    });
  });

  it('only resolves an imported run that failed a check', async () => {
    const { deps, buildId } = await loaded();
    expect(await recordResolution(deps, SAMPLE_CATALOG, { runId: 'run-NOPE', kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target shifted before the run.' })).toEqual({
      ok: false,
      error: 'run-NOPE is not a run of this approval.',
    });
    const passing = example(buildId, { source: 'SAMPLE-LAB-0102' }).replace(',12,pass', ',0,pass');
    await importRuns(deps, SAMPLE_CATALOG, passing);
    expect(await recordResolution(deps, SAMPLE_CATALOG, { runId: 'run-SAMPLE-LAB-0102', kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target shifted before the run.' })).toEqual({
      ok: false,
      error: 'SAMPLE-LAB-0102 passed every check; only a failed run needs a resolution.',
    });
  });
});

describe('the sample failed run offered on the page', () => {
  it('can be imported again after a new revision is saved', async () => {
    const f = fakeDeps();
    await loadSample(f.deps, PLAN);
    const row = async () => {
      const review = (await loadReview(f.store, 'U-102'))!;
      return exampleFailedRow({
        buildId: review.revision.buildId,
        date: '2026-12-01',
        vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
        testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
      });
    };
    expect((await importRuns(f.deps, SAMPLE_CATALOG, await row())).ok).toBe(true);
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect((await importRuns(f.deps, SAMPLE_CATALOG, await row())).ok).toBe(true);
  });
});
