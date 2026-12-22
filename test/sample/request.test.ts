import { describe, expect, it } from 'vitest';
import { JiraError } from '../../src/jira/port';
import { loadSample } from '../../src/sample/loader';
import { loadSampleRequest, sampleRequest } from '../../src/sample/request';
import { startOver } from '../../src/updates/reset';
import { readWorkItem, trackWorkItem } from '../../src/updates/work-item';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { PLAN, fakeDeps } from '../fakes/deps';

describe('the change request that comes with the sample', () => {
  it('is an ordinary work item, so that the menu entry has something to read', async () => {
    const f = fakeDeps();
    await loadSample(f.deps, PLAN);
    await loadSampleRequest(f.deps, PLAN);
    const request = await sampleRequest(f.deps);
    expect(request).toEqual({ issueKey: 'KAN-3', updateId: null });
    const issue = f.jira.byKey('KAN-3');
    expect(issue.properties).toEqual({});
    const read = await readWorkItem(f.deps, 'KAN-3');
    expect(read).toMatchObject({ ok: true, tracked: null, read: { changes: [{ key: 'aeb.warn_lead_s', approved: 2, to: 2.2 }], unclear: [], warnings: ['The text speaks of city traffic. The answer is for a change that always applies.'] } });
    expect(JSON.stringify(issue.fields.description)).toContain('fictional');
  });

  it('is created once, and is known as tracked once it is', async () => {
    const f = fakeDeps();
    await loadSampleRequest(f.deps, PLAN);
    await loadSampleRequest(f.deps, PLAN);
    expect(f.jira.issues).toHaveLength(1);
    const { id, key } = f.jira.issues[0]!;
    await trackWorkItem(f.deps, SAMPLE_CATALOG, { issue: { id, key }, change: { parameters: { 'aeb.warn_lead_s': 2.2 }, components: {} } });
    expect(await sampleRequest(f.deps)).toMatchObject({ issueKey: key, updateId: expect.stringMatching(/^U-/) });
  });

  it('never stops the sample from loading, and is not tried twice when its answer was lost', async () => {
    const f = fakeDeps();
    f.jira.rejectNext = new JiraError('Description is required', 400, false);
    await loadSampleRequest(f.deps, PLAN);
    expect(await sampleRequest(f.deps)).toBeNull();
    f.jira.loseNextResponse = true;
    await loadSampleRequest(f.deps, PLAN);
    await loadSampleRequest(f.deps, PLAN);
    expect(f.jira.issues).toHaveLength(1);
  });

  it('is hidden from someone who cannot open it, and serves again after starting over', async () => {
    const f = fakeDeps();
    await loadSample(f.deps, PLAN);
    await loadSampleRequest(f.deps, PLAN);
    f.jira.hidden.add(f.jira.byKey('KAN-3').id);
    expect(await sampleRequest(f.deps)).toBeNull();
    f.jira.hidden.clear();
    // It is an ordinary work item, so it stays in Jira. A second one would be a duplicate in the space.
    await startOver(f.deps);
    await loadSampleRequest(f.deps, PLAN);
    expect(await sampleRequest(f.deps)).toEqual({ issueKey: 'KAN-3', updateId: null });
    expect(f.jira.issues).toHaveLength(3);
  });

  it('is written again when it was deleted, or when the sample goes to another space', async () => {
    const f = fakeDeps();
    await loadSampleRequest(f.deps, PLAN);
    f.jira.deleted.add(f.jira.issues[0]!.id);
    await loadSampleRequest(f.deps, PLAN);
    expect(await sampleRequest(f.deps)).toMatchObject({ issueKey: 'KAN-2' });
    await loadSampleRequest(f.deps, { ...PLAN, projectId: 'another' });
    expect(await sampleRequest(f.deps)).toMatchObject({ issueKey: 'KAN-3' });
  });
});
