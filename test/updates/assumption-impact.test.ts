import { describe, expect, it } from 'vitest';
import { addAssumption, withdrawAssumption } from '../../src/approvals/assumptions';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { assumptionImpact } from '../../src/updates/assumption-impact';
import { createUpdate } from '../../src/updates/create';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const make = async (title: string, edits: Record<string, number>) => {
    const made = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title, edits, components: {}, retryOf: null });
    if (!made.ok) throw new Error(made.error);
    return made;
  };
  return { ...f, make };
}

describe('what rests on an assumption', () => {
  it('names every update that would need more runs without it, with the numbers', async () => {
    const f = await loaded();
    const later = await f.make('A little later', { 'aeb.ttc_brake_s': 1.15 });
    await f.make('Earlier warning', { 'aeb.warn_lead_s': 2.2 });
    expect(await assumptionImpact(f.deps, SAMPLE_CATALOG, 'EQ-1')).toEqual({
      ok: true,
      updates: [
        { updateId: 'U-102', issueKey: 'KAN-2', summary: 'AEB brake threshold change', testsLost: 4, runsNow: 9, runsWithout: 17 },
        { updateId: later.updateId, issueKey: later.issueKey, summary: 'A little later', testsLost: 5, runsNow: 10, runsWithout: 20 },
      ],
      notRead: 0,
    });
  });

  it('is what really happens when it is withdrawn', async () => {
    const f = await loaded();
    const before = await assumptionImpact(f.deps, SAMPLE_CATALOG, 'EQ-1');
    await withdrawAssumption(f.deps, SAMPLE_CATALOG, { assumptionId: 'EQ-1', reason: 'New study.' });
    const now = (await loadReview(f.store, 'U-102', {}, '2026-12-01'))!.result;
    expect(before.ok && before.updates[0]!.runsWithout).toBe(now.cases.reduce((n, c) => n + c.runsNeeded, 0));
  });

  it('costs nothing where another assumption covers the same tests', async () => {
    const f = await loaded();
    await addAssumption(f.deps, SAMPLE_CATALOG, { parameter: 'aeb.ttc_brake_s', lo: 1.0, hi: 1.2, caseIds: SAMPLE_CATALOG.approval.cases.map((c) => c.id), basis: 'A second study.', expiresAt: null });
    expect(await assumptionImpact(f.deps, SAMPLE_CATALOG, 'EQ-1')).toEqual({ ok: true, updates: [], notRead: 0 });
  });

  it('counts only updates the viewer can open, and refuses an unknown assumption', async () => {
    const f = await loaded();
    f.jira.hidden.add((await f.store.getUpdate('U-102'))!.issueId);
    expect(await assumptionImpact(f.deps, SAMPLE_CATALOG, 'EQ-1')).toMatchObject({ updates: [] });
    expect(await assumptionImpact(f.deps, SAMPLE_CATALOG, 'EQ-9')).toEqual({ ok: false, error: 'EQ-9 is not an assumption of this approval.' });
  });
});
