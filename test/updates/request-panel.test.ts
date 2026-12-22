// The panel on a work item answers by itself for a change request that nobody tracks.

import { beforeEach, describe, expect, it } from 'vitest';
import { exampleApproval } from '../../src/approvals/example';
import { createApproval } from '../../src/approvals/setup';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { createUpdate } from '../../src/updates/create';
import { besideUpdate, requestSummary } from '../../src/updates/request-panel';
import { PLAN, fakeDeps } from '../fakes/deps';

describe('the panel on a change request', () => {
  let f: ReturnType<typeof fakeDeps>;
  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });
  const on = (title: string, ...text: string[]) => requestSummary(f.deps, f.jira.write(title, ...text).id);

  it('gives the answer, what it rests on, and the update it cannot ship with', async () => {
    expect(await on('Warn the driver earlier in city traffic', 'Change the warning lead time from 2.0 s to 2.2 s.')).toEqual({
      kind: 'request',
      answers: [
        {
          approvalName: 'Sample M1 AEBS approval (fictional)',
          headline: 'All 10 tests still count',
          rests: 'All 10 of these tests count because an engineer accepted an assumption, not because of runs on the new values.',
          together: ['In one car with U-102: no test still counts, 20 new runs.'],
        },
      ],
      changes: ['Warning lead time: 2 s to 2.2 s'],
      readFrom: ['Change the warning lead time from 2.0 s to 2.2 s'],
      warnings: ['The text speaks of city traffic. The answer is for a change that always applies.'],
    });
  });

  it('answers for each vehicle the change can be about', async () => {
    const made = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
    expect(made.ok).toBe(true);
    const s = await on('Warn earlier', 'Change the warning lead time to 2.4 s.');
    expect(s).toMatchObject({ kind: 'request', answers: [{ headline: 'No test still counts: drive all 44 runs again' }, { headline: 'All 10 tests still count' }] });
  });

  it('asks where the value is not clear, also because of a comment', async () => {
    expect(await on('Lower the brake threshold', 'By a little.')).toMatchObject({ kind: 'question', asks: [{ label: 'Brake threshold', why: 'The text gives no value.' }] });
    const issue = f.jira.write('Brake later', 'Brake threshold to 1.1 s.');
    issue.comments.push('Sorry, 1.15 s.');
    expect(await requestSummary(f.deps, issue.id)).toMatchObject({ kind: 'question', asks: [{ why: 'A later comment speaks of 1.15 s.' }] });
  });

  it('names on a tracked update what it cannot ship with, and never an update the viewer cannot open', async () => {
    expect(await besideUpdate(f.deps, 'U-102')).toEqual([]);
    const other = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title: 'Warn earlier', edits: { 'aeb.warn_lead_s': 2.2 }, components: {}, retryOf: null });
    if (!other.ok) throw new Error(other.error);
    expect(await besideUpdate(f.deps, 'U-102')).toEqual([`In one car with ${other.updateId}: no test still counts, 20 new runs.`]);
    f.jira.hidden.add((await f.store.getUpdate(other.updateId))!.issueId);
    expect(await besideUpdate(f.deps, 'U-102')).toEqual([]);
  });

  it('says that there is nothing to compare with before an approval is there', async () => {
    const fresh = fakeDeps();
    expect(await requestSummary(fresh.deps, fresh.jira.write('Brake later', 'Brake threshold to 1.1 s.').id)).toEqual({ kind: 'no-approval' });
  });

  it('says that nothing changes when the request asks for the approved value', async () => {
    expect(await on('Brake as before', 'Set the brake threshold back to 1.2 s.')).toEqual({ kind: 'already', says: ['Brake threshold is already 1.2 s.'] });
  });

  it('says what its own work item is after the sample was started over', async () => {
    const { issueId } = (await f.store.getUpdate('U-102'))!;
    await f.store.clear(SAMPLE_CATALOG.approval.id);
    await loadSample(f.deps, PLAN);
    expect(await requestSummary(f.deps, issueId)).toEqual({ kind: 'removed' });
  });

  it('says nothing about other work items, and reads no comments for them', async () => {
    let asked = 0;
    const comments = f.jira.commentsOf.bind(f.jira);
    f.jira.commentsOf = (ids) => ((asked += 1), comments(ids));
    expect(await on('New colours for the radio', 'Dark mode by default.')).toBeNull();
    expect(asked).toBe(0);
  });
});
