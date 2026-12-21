import { beforeEach, describe, expect, it } from 'vitest';
import { exampleApproval } from '../../src/approvals/example';
import { createApproval } from '../../src/approvals/setup';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { jiraWork } from '../../src/updates/jira-work';
import { startOver } from '../../src/updates/reset';
import { trackWorkItem } from '../../src/updates/work-item';
import { PLAN, fakeDeps } from '../fakes/deps';

describe('change requests nobody has assessed', () => {
  let f: ReturnType<typeof fakeDeps>;
  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });
  const found = async () => (await jiraWork(f.deps, null)).requests;

  it('are found by the braking values they name, each with its answer', async () => {
    const later = f.jira.write('Brake later on motorways', 'Change the brake threshold from 1.2 s to 1.1 s.');
    const open = f.jira.write('Revisit the brake threshold', 'It feels too early.');
    f.jira.write('New theme for the radio', 'Dark mode by default.');
    expect(await found()).toEqual([
      {
        issueKey: later.key,
        summary: 'Brake later on motorways',
        names: ['Brake threshold: 1.2 s to 1.1 s'],
        releases: [],
        answer: { approvalName: 'Sample M1 AEBS approval (fictional)', kept: 5, total: 10, runsNeeded: 9 },
      },
      { issueKey: open.key, summary: 'Revisit the brake threshold', names: ['Brake threshold: new value unclear'], releases: [], answer: null },
    ]);
  });

  it('are not work items that only mention a component no braking test depends on', async () => {
    f.jira.write('Translate the media app', 'French and Hindi.');
    const update = f.jira.write('Media app 9.2.0', 'Update the media app from 9.0.0 to 9.2.0.');
    Object.assign(update.fields, { fixVersions: [{ id: '7', name: '2026.12' }] });
    expect(await found()).toMatchObject([{ issueKey: update.key, answer: { kept: 10, runsNeeded: 0 } }]);
  });

  it('leave the list once they are tracked, done or closed to the viewer', async () => {
    const one = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
    const two = f.jira.write('Warn earlier', 'Change the warning lead time to 2.2 s.');
    const three = f.jira.write('Warn later', 'Change the warning lead time to 1.9 s.');
    await trackWorkItem(f.deps, SAMPLE_CATALOG, { issue: { id: one.id, key: one.key }, change: { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} } });
    two.fields.done = true;
    f.jira.hidden.add(three.id);
    expect(await found()).toEqual([]);
  });

  it('come back when Warrant forgot them by starting over, but not the work items Warrant wrote itself', async () => {
    const one = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
    await trackWorkItem(f.deps, SAMPLE_CATALOG, { issue: { id: one.id, key: one.key }, change: { parameters: { 'aeb.ttc_brake_s': 1.1 }, components: {} } });
    await startOver(f.deps);
    await loadSample(f.deps, PLAN);
    expect(await found()).toMatchObject([{ issueKey: one.key }]);
  });

  it('stay while they are in a release that is still to come, even when the work on them is done', async () => {
    const two = f.jira.write('Warn earlier', 'Change the warning lead time to 2.2 s.');
    Object.assign(two.fields, { done: true, fixVersions: [{ id: '7', name: '2026.12' }] });
    expect(await found()).toMatchObject([{ issueKey: two.key, releases: ['2026.12'] }]);
  });

  it('are read against the approval they fit best', async () => {
    const made = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
    if (!made.ok) throw new Error('setup');
    f.jira.write('Brake earlier for cyclists', 'Change the crossing brake threshold from 1.0 s to 1.1 s.');
    expect(await found()).toMatchObject([{ names: ['Brake threshold, crossing: 1 s to 1.1 s'], answer: { kept: 10, total: 22, runsNeeded: 24 } }]);
  });
});
