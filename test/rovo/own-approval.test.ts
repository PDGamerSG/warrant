// The agent and the issue panel on an approval with pedestrian and bicycle cases.

import { describe, expect, it } from 'vitest';
import { exampleApproval } from '../../src/approvals/example';
import { createApproval } from '../../src/approvals/setup';
import { ALL_CASES, casesFor } from '../../src/engine/regulation';
import { explainCase, getTestPlan, listUpdates, previewChange } from '../../src/rovo/answers';
import { matchCases, matchParameter } from '../../src/rovo/inputs';
import { createUpdate } from '../../src/updates/create';
import { issueSummary } from '../../src/view/issue-summary';
import { toUpdateView } from '../../src/view/update-view';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';

async function van() {
  const f = fakeDeps();
  const approval = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
  if (!approval.ok) throw new Error(approval.errors.join('\n'));
  const { catalog } = (await f.store.getApproval(approval.approvalId))!;
  const update = await createUpdate(f.deps, PLAN, catalog, { title: 'Earlier crossing brake', edits: { 'aeb.crossing_ttc_s': 1.1 }, components: {}, retryOf: null });
  if (!update.ok) throw new Error(update.error);
  return { ...f, approval, catalog, updateId: update.updateId };
}

describe('the agent on an approval of your own', () => {
  it('names the approval and counts its tests', async () => {
    const { deps } = await van();
    expect(await listUpdates(deps)).toMatchObject({
      updates: [{ approval: 'Sample N1 van AEBS approval (fictional)', supportedCases: 10, openCases: 12, newRunsNeeded: 24 }],
    });
  });

  it('plans the track by load and target', async () => {
    const { deps, updateId } = await van();
    const plan = await getTestPlan(deps, { update: updateId });
    if ('error' in plan) throw new Error(plan.error);
    expect(plan.runsToDrive).toBe(24);
    expect(plan.blocks.map((b) => b.block)).toEqual([
      'Driver only, bicycle tests',
      'Driver only, pedestrian tests',
      'Fully loaded, pedestrian tests',
      'Fully loaded, bicycle tests',
    ]);
    expect(plan.blocks[0]!.setup).toContain('0.1 m');
    expect(plan.blocks[0]!.setup).toContain('2,000 lux');
  });

  it('previews the value the user means and explains a bicycle test', async () => {
    const { deps, updateId } = await van();
    expect(await previewChange(deps, { update: updateId, parameter: 'crossing threshold', value: '1.0 s' })).toMatchObject({
      supportedCases: { saved: 10, preview: 22 },
    });
    expect(await explainCase(deps, { update: updateId, case: 'bicycle 36 fully loaded' })).toMatchObject({ case: 'Van: crossing bicycle, 36 km/h, fully loaded' });
  });
});

describe('words for the wider set of tests', () => {
  it.each([
    ['n1-stat-mm-20', ['n1-stat-mm-20']],
    ['pedestrian 60 driver only', ['n1-ped-ro-60']],
    ['cyclist at 40', ['n1-bike-ro-40']],
    ['moving car 58', ['n1-mov-mm-58']],
  ])('%s', (text, ids) => {
    expect(matchCases(text, casesFor('N1', ['car', 'pedestrian', 'bicycle'])).map((c) => c.id)).toEqual(ids);
  });

  it('prefers the longer of two ids that both fit', () => {
    expect(matchCases('n1-ped-mm-20', ALL_CASES).map((c) => c.id)).toEqual(['n1-ped-mm-20']);
  });

  it('does not guess between values that fit equally well', async () => {
    const { catalog } = await van();
    expect(matchParameter('brake threshold', catalog.parameters)).toBeUndefined();
    expect(matchParameter('brake threshold for cars', catalog.parameters)).toBe('aeb.car_ttc_s');
  });
});

describe('what the page says about an approval of your own', () => {
  it('names the tests a declared value is limited to', async () => {
    const { store, updateId } = await van();
    const review = (await loadReview(store, updateId))!;
    const view = toUpdateView(review.result, review.input);
    expect(view.declarations).toMatchObject([{ item: 'Brake threshold, crossing', says: 'declared to affect only pedestrian and bicycle tests' }]);
    expect(view.headline).toBe('10 of 22 tests still count: drive 24 new runs, not 44');
  });

  it('shows the approval on its own work item', async () => {
    const { store, jira, approval, updateId } = await van();
    expect(await issueSummary(store, jira.byKey(approval.ok ? approval.issueKey : '').id)).toEqual({
      kind: 'approval',
      approvalId: 'A-1',
      name: 'Sample N1 van AEBS approval (fictional)',
      cases: 22,
      runs: 44,
      updates: [updateId],
    });
  });

  it.each([
    ['pedestrian brake threshold', 'Brake threshold, crossing'],
    ['bicycle threshold', 'Brake threshold, crossing'],
    ['car brake threshold', 'Brake threshold, cars'],
    ['brake threshold for cars', 'Brake threshold, cars'],
  ])('knows which value "%s" is', async (parameter, label) => {
    const { deps, updateId } = await van();
    const preview = await previewChange(deps, { update: updateId, parameter, value: '1.2 s' });
    expect(preview).toMatchObject({ parameter: expect.stringContaining(label) });
  });

  it('asks which of two values "brake threshold" is, instead of picking one', async () => {
    const { deps, updateId } = await van();
    expect(await previewChange(deps, { update: updateId, parameter: 'brake threshold', value: '1.2 s' })).toEqual({
      error: '"brake threshold" can mean "Brake threshold, cars" or "Brake threshold, crossing". Ask the user which one.',
    });
  });
});
