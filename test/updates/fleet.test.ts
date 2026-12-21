import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exampleApproval, exampleTruck } from '../../src/approvals/example';
import { createApproval } from '../../src/approvals/setup';
import type { Catalog } from '../../src/approvals/catalog';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { createUpdate } from '../../src/updates/create';
import { fleetCheck } from '../../src/updates/fleet';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

const change = (parameters: Record<string, number>, components: Record<string, string> = {}) => ({ parameters, components });

describe('one change on every vehicle approval', () => {
  let f: ReturnType<typeof fakeDeps>;
  let van: Catalog;
  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
    const made = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
    if (!made.ok) throw new Error('setup');
    van = (await f.store.getApproval(made.approvalId))!.catalog;
  });

  it('decides the same change again for each other approval, with the runs of that approval only', async () => {
    expect(await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.warn_lead_s': 2.4 }))).toEqual([
      {
        approvalId: 'A-1',
        approvalName: van.approval.name,
        vehicle: 'Sample van, 2.0 L, RHD',
        found: 'changes',
        missing: [],
        edits: { 'aeb.warn_lead_s': 2.4 },
        components: {},
        answer: { changes: ['Warning lead time: 2.2 s to 2.4 s'], kept: 0, total: 22, runsNeeded: 44, onHold: 0 },
        assessedAs: null,
      },
    ]);
  });

  it('says when another vehicle already has the value, and when it has no such value', async () => {
    expect(await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.warn_lead_s': 2.2 }))).toMatchObject([{ found: 'already-there', answer: null }]);
    expect(await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.ttc_brake_s': 1.1 }))).toMatchObject([
      { found: 'not-there', missing: ['Brake threshold'], answer: null },
    ]);
  });

  it('names the part it could not carry over instead of leaving it out silently', async () => {
    const [row] = await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.4 }, { 'aeb-ctrl': '7.3.0' }));
    expect(row).toMatchObject({ found: 'changes', missing: ['Brake threshold'], edits: { 'aeb.warn_lead_s': 2.4 }, components: { 'aeb-ctrl': '7.3.0' } });
  });

  it('finds the update that already assesses it there', async () => {
    const made = await createUpdate(f.deps, PLAN, van, { title: 'Same on the van', edits: { 'aeb.warn_lead_s': 2.4 }, components: {}, retryOf: null });
    if (!made.ok) throw new Error(made.error);
    expect(await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.warn_lead_s': 2.4 }))).toMatchObject([{ assessedAs: made.updateId }]);
  });

  it('does not read every update of the other vehicle to find it, and goes by its current revision', async () => {
    const make = async (value: number) => {
      const made = await createUpdate(f.deps, PLAN, van, { title: `Warn at ${value}`, edits: { 'aeb.warn_lead_s': value }, components: {}, retryOf: null });
      if (!made.ok) throw new Error(made.error);
      return made.updateId;
    };
    for (const value of [2.5, 2.6, 2.7, 2.8]) await make(value);
    const wanted = await make(2.4);
    const reads = vi.spyOn(f.store, 'getRevision');
    expect(await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.warn_lead_s': 2.4 }))).toMatchObject([{ assessedAs: wanted }]);
    expect(reads).toHaveBeenCalledTimes(1);
    await saveRevision(f.deps, { updateId: wanted, baseRevision: 1, edits: { 'aeb.warn_lead_s': 2.9 } });
    expect(await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.warn_lead_s': 2.4 }))).toMatchObject([{ assessedAs: null }]);
  });

  it('carries a component to a truck, but never a value that was tuned for a car', async () => {
    const made = await createApproval(f.deps, PLAN, exampleTruck(), '2026-12-19', null);
    if (!made.ok) throw new Error('setup');
    const onTruck = async (c: ReturnType<typeof change>) => (await fleetCheck(f.deps, SAMPLE_CATALOG, c)).find((r) => r.approvalId === made.approvalId)!;
    // Both have a brake threshold, 1.2 s on the car and 1.6 s on the truck.
    expect(await onTruck(change({ 'aeb.ttc_brake_s': 1.1 }))).toMatchObject({ found: 'not-there', missing: [], answer: null });
    expect(await onTruck(change({ 'aeb.ttc_brake_s': 1.1 }, { 'aeb-ctrl': '7.3.0' }))).toMatchObject({ found: 'changes', missing: [], edits: {}, components: { 'aeb-ctrl': '7.3.0' }, answer: { kept: 0, total: 7, runsNeeded: 14 } });
  });

  it('works from the other side and leaves out approvals the viewer cannot open', async () => {
    expect(await fleetCheck(f.deps, van, change({ 'aeb.warn_lead_s': 2.4 }))).toMatchObject([{ approvalId: 'sample-approval', answer: { kept: 10, runsNeeded: 0 } }]);
    f.jira.hidden.add((await f.store.listApprovals())[0]!.issueId);
    expect(await fleetCheck(f.deps, SAMPLE_CATALOG, change({ 'aeb.warn_lead_s': 2.4 }))).toEqual([]);
  });
});
