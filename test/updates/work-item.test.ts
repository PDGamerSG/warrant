import { beforeEach, describe, expect, it } from 'vitest';
import { exampleApproval } from '../../src/approvals/example';
import { createApproval } from '../../src/approvals/setup';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { workflowAnswer } from '../../src/updates/gate';
import { readWorkItem, trackWorkItem, tryChange } from '../../src/updates/work-item';
import { loadReview } from '../../src/updates/review';
import { issueSummary } from '../../src/view/issue-summary';
import { PLAN, fakeDeps } from '../fakes/deps';

const SAMPLE = 'sample-approval';
const CHANGE = { change: { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} } };

describe('starting from a work item that is already in Jira', () => {
  let f: ReturnType<typeof fakeDeps>;
  beforeEach(() => {
    f = fakeDeps();
  });

  it('reads the change and answers before anything is saved', async () => {
    const issue = f.jira.write('Brake later on motorways', 'Field feedback: too many early interventions.', 'Change the brake threshold from 1.2 s to 1.1 s.');
    const read = await readWorkItem(f.deps, issue.key);
    expect(read).toMatchObject({
      ok: true,
      issue: { id: issue.id, key: issue.key, summary: 'Brake later on motorways' },
      canEdit: true,
      tracked: null,
      approvalId: SAMPLE,
      fits: [{ id: SAMPLE, changes: 1 }],
      read: { changes: [{ key: 'aeb.ttc_brake_s', to: 1.1, quote: 'Change the brake threshold from 1.2 s to 1.1 s' }] },
    });
    expect(await tryChange(f.deps, SAMPLE_CATALOG, { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} })).toMatchObject({
      headline: '5 of 10 tests still count: drive 9 new runs, not 20',
      kept: 5,
      total: 10,
      runsNeeded: 9,
      open: { length: 5 },
    });
    expect(await f.store.listUpdates()).toEqual([]);
    expect(issue.properties).toEqual({});
  });

  it('reads the title too', async () => {
    const issue = f.jira.write('Warning lead time from 2.0 s to 2.2 s');
    expect(await readWorkItem(f.deps, issue.id)).toMatchObject({ read: { changes: [{ key: 'aeb.warn_lead_s', to: 2.2 }] } });
  });

  it('tracks the work item itself instead of creating another one', async () => {
    const issue = f.jira.write('Brake later on motorways', 'Change the brake threshold from 1.2 s to 1.1 s.');
    const before = f.jira.issues.length;
    const made = await trackWorkItem(f.deps, SAMPLE_CATALOG, { ...CHANGE, issue: { id: issue.id, key: issue.key } });
    expect(made).toMatchObject({ ok: true, issueKey: issue.key });
    if (!made.ok) return;
    expect(f.jira.issues).toHaveLength(before);
    expect(issue.fields.summary).toBe('Brake later on motorways');
    // The panel shows on issues with this property, and the workflow rule finds the update by its issue.
    expect(issue.properties['warrant-op']).toBeDefined();
    expect(issue.properties['warrant-update']).toEqual({ updateId: made.updateId });
    expect(await issueSummary(f.store, issue.id)).toMatchObject({ kind: 'update', updateId: made.updateId, newRunsNeeded: 9 });
    expect((await loadReview(f.store, made.updateId))!.result.counts['needs-evidence']).toBe(5);
    expect(await workflowAnswer(f.store, { issue: { id: issue.id } })).toMatchObject({ result: false });
    expect(await readWorkItem(f.deps, issue.key)).toMatchObject({ tracked: { kind: 'update', updateId: made.updateId } });
  });

  it('does not track one work item twice', async () => {
    const issue = f.jira.write('Brake later on motorways');
    const request = { ...CHANGE, issue: { id: issue.id, key: issue.key } };
    const first = await trackWorkItem(f.deps, SAMPLE_CATALOG, request);
    const again = await trackWorkItem(f.deps, SAMPLE_CATALOG, request);
    expect(first).toMatchObject({ ok: true });
    expect(again).toEqual({ ok: false, error: `${issue.key} is already assessed as ${first.ok && first.updateId}.` });
    expect(await f.store.listUpdates()).toHaveLength(1);
  });

  it('does not track a re-test task or an approval as an update', async () => {
    const van = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
    if (!van.ok) throw new Error('setup');
    const { issueId, issueKey } = (await f.store.listApprovals())[0]!;
    expect(await trackWorkItem(f.deps, SAMPLE_CATALOG, { ...CHANGE, issue: { id: issueId, key: issueKey } })).toEqual({
      ok: false,
      error: `${issueKey} is approval ${van.approvalId} in Warrant.`,
    });
  });

  it('needs the right to edit the work item', async () => {
    const issue = f.jira.write('Brake later on motorways');
    f.jira.readOnly.add(issue.id);
    expect(await readWorkItem(f.deps, issue.key)).toMatchObject({ canEdit: false });
    expect(await trackWorkItem(f.deps, SAMPLE_CATALOG, { ...CHANGE, issue: { id: issue.id, key: issue.key } })).toEqual({
      ok: false,
      error: `Only people who can edit ${issue.key} can assess it.`,
    });
    f.jira.hidden.add(issue.id);
    expect(await readWorkItem(f.deps, issue.key)).toEqual({ ok: false, error: `There is no work item ${issue.key} that you can open.` });
  });

  it('picks the approval whose values the text names, and lists the others that fit', async () => {
    await loadSample(f.deps, PLAN);
    await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
    const crossing = f.jira.write('Crossing targets', 'Brake threshold, crossing: 1.0 s to 1.1 s');
    expect(await readWorkItem(f.deps, crossing.key)).toMatchObject({ approvalId: 'A-1', fits: [{ id: 'A-1', changes: 1 }] });
    const both = f.jira.write('Warning', 'Warning lead time to 2.4 s');
    expect(await readWorkItem(f.deps, both.key)).toMatchObject({ approvalId: 'A-1', fits: [{ id: 'A-1' }, { id: SAMPLE }] });
    expect(await readWorkItem(f.deps, both.key, SAMPLE)).toMatchObject({ approvalId: SAMPLE });
    const none = f.jira.write('Buy coffee');
    expect(await readWorkItem(f.deps, none.key)).toMatchObject({ approvalId: 'A-1', fits: [], read: { changes: [], unclear: [] } });
  });
});
