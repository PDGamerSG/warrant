// A change is often decided in the comments of its work item, after the description was written.

import { beforeEach, describe, expect, it } from 'vitest';
import { assessChange } from '../../src/rovo/answers';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { jiraWork } from '../../src/updates/jira-work';
import { readWithComments } from '../../src/updates/read-change';
import { ruleStep } from '../../src/updates/rule-step';
import { readWorkItem } from '../../src/updates/work-item';
import { PLAN, fakeDeps } from '../fakes/deps';

const read = (text: string, ...comments: string[]) => readWithComments({ summary: 'Brake later', text, comments }, SAMPLE_CATALOG);
const LATER = 'Change the brake threshold from 1.2 s to 1.1 s.';

describe('a change request with comments', () => {
  it('stays as it is when they add nothing, or say the same', () => {
    expect(read(LATER, 'Good idea.', 'When is this planned?').changes).toMatchObject([{ to: 1.1 }]);
    expect(read(LATER, 'Agreed, brake threshold to 1.1 s.')).toMatchObject({ changes: [{ to: 1.1 }], unclear: [] });
  });

  it('is asked about when a later comment gives another value', () => {
    expect(read(LATER, 'After the winter test: brake threshold to 1.15 s.')).toMatchObject({
      changes: [],
      unclear: [{ label: 'Brake threshold', why: 'The description says 1.1 s, a later comment says 1.15 s.', quote: 'After the winter test: brake threshold to 1.15 s' }],
    });
    // Back to the first value: nothing is open any more.
    expect(read(LATER, 'Brake threshold to 1.15 s?', 'No, set the brake threshold to 1.1 s as written.').changes).toMatchObject([{ to: 1.1 }]);
  });

  it('is asked about when a comment turns the value down', () => {
    expect(read(LATER, 'The brake threshold of 1.1 s was rejected by the safety board.')).toMatchObject({ changes: [], unclear: [{ why: 'A later comment says that this value is not wanted.' }] });
  });

  it('gets the value from a comment when the description left it open', () => {
    expect(read('Lower the brake threshold by a little.', 'Let us set the brake threshold to 1.1 s.')).toMatchObject({
      changes: [{ key: 'aeb.ttc_brake_s', to: 1.1, inComment: true, quote: 'Let us set the brake threshold to 1.1 s' }],
      unclear: [],
    });
  });

  it('does not take a change that only a comment speaks of', () => {
    expect(read(LATER, 'The display team also moved the warning lead time from 2.0 s to 2.2 s.')).toMatchObject({
      changes: [{ to: 1.1 }],
      unclear: [{ label: 'Warning lead time', why: 'Only a comment speaks of it: 2.2 s.' }],
    });
  });
});

describe('comments in Jira', () => {
  let f: ReturnType<typeof fakeDeps>;
  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });
  const discussed = () => {
    const issue = f.jira.write('Brake later', LATER);
    issue.comments.push('Looks fine.', 'Brake threshold to 1.15 s after all.');
    return issue;
  };

  it('are read on the work item, by the automation step, by the agent and in the list', async () => {
    const issue = discussed();
    const why = 'The description says 1.1 s, a later comment says 1.15 s.';
    expect(await readWorkItem(f.deps, issue.key)).toMatchObject({ read: { changes: [], unclear: [{ why }] } });
    expect(await assessChange(f.deps, { workItem: issue.key })).toMatchObject({ error: expect.stringContaining(why) as string });
    expect((await jiraWork(f.deps, null)).requests).toMatchObject([{ issueKey: issue.key, answer: null }]);
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'value-needed' });
    expect(issue.comments.at(-1)).toContain(why);
  });

  it('that Warrant wrote itself are left out', async () => {
    const issue = f.jira.write('Brake later', LATER);
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'answered', commented: true });
    expect(issue.comments[0]).toContain('Warrant:');
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'answered', newRuns: 9, commented: false });
  });

  it('do not matter to the answer when Jira does not give them', async () => {
    const issue = discussed();
    f.jira.commentsOf = () => Promise.reject(new Error('Jira 503'));
    await expect(readWorkItem(f.deps, issue.key)).rejects.toThrow('503');
    expect((await jiraWork(f.deps, null)).requests).toMatchObject([{ issueKey: issue.key }]);
  });
});
