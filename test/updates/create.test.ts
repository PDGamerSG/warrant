import { describe, expect, it } from 'vitest';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { SETTLE_MS } from '../../src/jira/create-once';
import { createUpdate } from '../../src/updates/create';
import { loadReview } from '../../src/updates/review';
import { parseNewUpdateRequest } from '../../src/view/requests';
import { PLAN, fakeDeps } from '../fakes/deps';

const REQUEST = { title: 'Earlier collision warning', edits: { 'aeb.warn_lead_s': 2.2 }, components: {}, retryOf: null };

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return f;
}

describe('assessing another change', () => {
  it('creates a Jira issue and a first revision, and evaluates it like any update', async () => {
    const f = await loaded();
    expect(await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, REQUEST)).toEqual({ ok: true, updateId: 'U-103', issueKey: 'KAN-3' });
    const issue = f.jira.byKey('KAN-3');
    expect(issue.fields.summary).toBe('U-103 · Earlier collision warning');
    expect(issue.properties['warrant-update']).toEqual({ updateId: 'U-103' });
    expect(await f.store.getUpdate('U-103')).toMatchObject({ summary: 'Earlier collision warning', currentRevision: 1 });
    const review = (await loadReview(f.store, 'U-103'))!;
    expect(review.result.changedParameters).toEqual(['aeb.warn_lead_s']);
    // EQ-2 lets the warning lead move between 2.0 and 2.4 s for every case.
    expect(review.result.counts['carried-forward-under-assumption']).toBe(10);
  });

  it('never combines two assumptions', async () => {
    const f = await loaded();
    await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { ...REQUEST, edits: { 'aeb.warn_lead_s': 2.2, 'aeb.ttc_brake_s': 1.1 } });
    const review = (await loadReview(f.store, 'U-103'))!;
    expect(review.result.counts['needs-evidence']).toBe(10);
    expect(review.result.cases[0]!.reason).toBe('multiple-parameters-changed');
  });

  it('treats a new braking controller as a changed component', async () => {
    const f = await loaded();
    await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { ...REQUEST, edits: {}, components: { 'aeb-ctrl': '4.2.0' } });
    const review = (await loadReview(f.store, 'U-103'))!;
    expect(review.result.cases.every((c) => c.reason === 'component-changed')).toBe(true);
  });

  it('numbers updates in order', async () => {
    const f = await loaded();
    await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, REQUEST);
    expect(await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, REQUEST)).toMatchObject({ updateId: 'U-104' });
  });

  it('finishes a creation whose Jira answer was lost, without a second issue', async () => {
    const f = await loaded();
    f.jira.loseNextResponse = true;
    f.jira.lagIndex = true;
    const first = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, REQUEST);
    expect(first).toEqual({ ok: false, pending: 'U-103', error: 'Jira has not confirmed U-103 yet. Try again in a minute; nothing is created twice.' });
    f.jira.indexAll();
    f.advance(SETTLE_MS + 1);
    expect(await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { ...REQUEST, retryOf: 'U-103' })).toMatchObject({ ok: true, updateId: 'U-103' });
    expect(f.jira.issues).toHaveLength(3);
  });
});

describe('the new update form', () => {
  it('accepts a title and a changed value', () => {
    expect(parseNewUpdateRequest({ title: ' Earlier collision warning ', edits: { 'aeb.warn_lead_s': '2.2' } }, SAMPLE_CATALOG)).toEqual({ ok: true, ...REQUEST });
  });

  it.each([
    ['a title', { title: 'x' }, 'Give the update a title of 5 to 120 characters.'],
    ['a change', { edits: { 'aeb.warn_lead_s': '2.0' } }, 'Change at least one value from the approved software.'],
    ['values inside their bounds', { edits: { 'aeb.warn_lead_s': '99' } }, 'Warning lead time must be a number between 1 and 3 s.'],
    ['a known parameter', { edits: { 'aeb.other': '1' } }, 'aeb.other cannot be edited.'],
    ['a version number', { components: { 'aeb-ctrl': 'a new one' } }, 'Write the version of Braking controller like 4.2.0, without spaces.'],
  ])('asks for %s', (_name, patch, error) => {
    const base = { title: 'Earlier collision warning', edits: { 'aeb.warn_lead_s': '2.2' } };
    expect(parseNewUpdateRequest({ ...base, ...patch }, SAMPLE_CATALOG)).toEqual({ ok: false, error });
  });

  it('names the update after its change when no title is given', () => {
    const titled = (patch: object) => {
      const r = parseNewUpdateRequest({ edits: { 'aeb.warn_lead_s': '2.2' }, ...patch }, SAMPLE_CATALOG);
      return r.ok ? r.title : r.error;
    };
    expect(titled({ title: '  ' })).toBe('Warning lead time: 2 s to 2.2 s');
    expect(titled({ components: { 'aeb-ctrl': '4.2.0' } })).toBe('Warning lead time: 2 s to 2.2 s; Braking controller: 4.1.0 to 4.2.0');
    const many = titled({ edits: { 'aeb.warn_lead_s': '2.2', 'aeb.ttc_brake_s': '1.1', 'aeb.max_speed_kph': '80' }, components: { 'aeb-ctrl': '4.2.0' } });
    expect(many.length).toBeLessThanOrEqual(120);
    expect(many).toMatch(/ and \d more$/);
  });

  it('ignores a controller version that is the approved one', () => {
    expect(parseNewUpdateRequest({ title: 'Earlier collision warning', edits: {}, components: { 'aeb-ctrl': '4.1.0' } }, SAMPLE_CATALOG)).toMatchObject({ ok: false });
  });
});
