import { describe, expect, it } from 'vitest';
import type { CaseState, UpdateResult } from '../../src/engine/types';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

const states = (r: UpdateResult): CaseState[] => r.cases.map((c) => c.state);

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return f;
}

describe('stored update review', () => {
  it('evaluates the current stored revision', async () => {
    const { store } = await loaded();
    const review = await loadReview(store, 'U-102');
    expect(review?.revision.revision).toBe(2);
    expect(review?.result.counts['needs-evidence']).toBe(5);
  });

  it('applies draft edits without saving them', async () => {
    const { store } = await loaded();
    const review = await loadReview(store, 'U-102', { 'aeb.ttc_brake_s': 0.9 });
    expect(review?.result.counts['needs-evidence']).toBe(10);
    expect((await store.getUpdate('U-102'))?.currentRevision).toBe(2);
  });

  it('returns null for an update that is not stored', async () => {
    const { store } = fakeDeps();
    expect(await loadReview(store, 'U-102')).toBeNull();
  });
});

describe('saving a revision', () => {
  it('saves the edit as the next revision', async () => {
    const { store, deps } = await loaded();
    const saved = await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect(saved).toEqual({ ok: true, revision: 3 });
    const review = await loadReview(store, 'U-102');
    expect(review?.revision.revision).toBe(3);
    expect(review?.revision.parameters['aeb.ttc_brake_s']).toBe(0.9);
    expect(review?.result.counts['needs-evidence']).toBe(10);
  });

  it('rejects a save based on a revision that is no longer current', async () => {
    const { store, deps } = await loaded();
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    const stale = await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 1.0 } });
    expect(stale).toMatchObject({ ok: false, stale: true });
    expect((await store.getUpdate('U-102'))?.currentRevision).toBe(3);
  });

  it('lets exactly one of two simultaneous saves become the next revision', async () => {
    const { store, deps } = await loaded();
    const results = await Promise.all([
      saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } }),
      saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 1.0 } }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.stale)).toHaveLength(1);
    expect((await store.getUpdate('U-102'))?.currentRevision).toBe(3);
  });

  it('A to B to A: the final revision gives the same answer as the first', async () => {
    const { store, deps } = await loaded();
    const before = states((await loadReview(store, 'U-102'))!.result);
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 3, edits: { 'aeb.ttc_brake_s': 1.1 } });
    const after = await loadReview(store, 'U-102');
    expect(after?.revision.revision).toBe(4);
    expect(states(after!.result)).toEqual(before);
  });

  it('refuses a save that changes nothing', async () => {
    const { deps } = await loaded();
    const result = await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 1.1 } });
    expect(result).toEqual({ ok: false, error: 'No change to save: revision 2 already has these values.' });
  });

  it('refuses an update that is not loaded', async () => {
    const { deps } = fakeDeps();
    const result = await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect(result).toEqual({ ok: false, error: 'U-102 is not loaded. Load the sample first.' });
  });

  it('records who saved the revision', async () => {
    const { store, deps } = await loaded();
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect((await store.getRevision('U-102', 3))?.createdBy).toBe('reviewer-1');
    expect(store.auditLog.at(-1)).toMatchObject({ action: 'revision-saved', subject: 'U-102', detail: { revision: 3 } });
  });
});
