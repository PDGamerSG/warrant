import { beforeEach, describe, expect, it } from 'vitest';
import { exampleApproval, exampleTruck } from '../../src/approvals/example';
import { createApproval } from '../../src/approvals/setup';
import { JiraError } from '../../src/jira/port';
import { loadSample } from '../../src/sample/loader';
import { ruleStep } from '../../src/updates/rule-step';
import { PLAN, fakeDeps } from '../fakes/deps';

describe('the step in a Jira automation rule', () => {
  let f: ReturnType<typeof fakeDeps>;
  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });

  it('answers a new change request in a comment, with the sentence it read', async () => {
    const issue = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
    expect(await ruleStep(f.deps, issue.key)).toEqual({
      status: 'answered',
      headline: '5 of 10 tests still count: drive 9 new runs, not 20',
      newRuns: 9,
      commented: true,
    });
    expect(issue.comments).toHaveLength(1);
    const [comment] = issue.comments;
    expect(comment).toContain('5 of 10 tests still count: drive 9 new runs, not 20');
    expect(comment).toContain('4 of these 5 tests count because an engineer accepted an assumption, not because of runs on the new values.');
    expect(comment).toContain('“Change the brake threshold from 1.2 s to 1.1 s”');
    expect(comment).toContain('moving car, fully loaded: 30 and 60 km/h');
    expect(comment).toContain('Not decided here: false reactions');
    expect(comment).toContain('fictional');
    // Everyone who sees the work item sees the comment, so it names no lab report and no other update.
    expect(comment).not.toMatch(/LAB-|U-10\d/);
  });

  it('stays silent on a work item that names no braking value', async () => {
    const issue = f.jira.write('New theme for the radio', 'Dark mode by default.');
    expect(await ruleStep(f.deps, issue.key)).toEqual({ status: 'no-braking-change', headline: 'This work item names no braking value of an approval.', newRuns: 0, commented: false });
    expect(issue.comments).toEqual([]);
  });

  it.each([
    ['Tune AEB for heavy rain', 'Customers ask for it.', 'AEB'],
    ['Fix the frozen rear view', 'The camera software keeps the last picture. Update it over the air.', 'camera software'],
    ['Calibrate the radar again', 'New firmware from the supplier.', 'radar'],
    ['Emergency braking feels late', '', 'emergency braking'],
  ])('asks a person to look when a text is close to emergency braking but names no value: %s', async (title, text, word) => {
    const issue = f.jira.write(title, ...(text ? [text] : []));
    expect(await ruleStep(f.deps, issue.key)).toEqual({
      status: 'look-needed',
      headline: 'This work item can touch emergency braking, but names no value or component of an approval.',
      newRuns: 0,
      commented: true,
    });
    expect(issue.comments).toEqual([
      [
        `Warrant: this text speaks of ${word}, and braking tests can depend on that. It names no value or component of an approval, so Warrant cannot say which tests still count.`,
        'If braking software changes, write what changes, such as “brake threshold from 1.2 s to 1.1 s” or “braking controller from 4.1.0 to 4.2.0”. If not, nothing is needed.',
      ].join('\n'),
    ]);
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ commented: false });
  });

  it('writes a comment once, also when Jira refuses or loses one', async () => {
    const issue = f.jira.write('Emergency braking feels late');
    const write = f.jira.addComment.bind(f.jira);
    f.jira.addComment = async () => {
      throw new JiraError('Comments are closed', 403, false);
    };
    await expect(ruleStep(f.deps, issue.key)).rejects.toThrow('Comments are closed');
    // Written, but the answer was lost.
    f.jira.addComment = async (id, text) => {
      await write(id, text);
      throw new JiraError('socket hang up', null, true);
    };
    await expect(ruleStep(f.deps, issue.key)).rejects.toThrow('socket hang up');
    f.jira.addComment = write;
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ commented: false });
    expect(issue.comments).toHaveLength(1);
  });

  it.each(['Order brake pads for the workshop cars', 'New camera for the photo studio', 'Radar chart on the sales dashboard'])('stays silent on %s', async (title) => {
    const issue = f.jira.write(title, 'Before Friday, please.');
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'no-braking-change', commented: false });
  });

  it('stays silent where only a component is mentioned that no braking test depends on', async () => {
    const issue = f.jira.write('Translate the media app', 'French and Hindi.');
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'no-braking-change', commented: false });
  });

  it('asks for the value when the text leaves it open', async () => {
    const issue = f.jira.write('Lower the brake threshold', 'By 0.1 s, please.');
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'value-needed', newRuns: 0, commented: true });
    expect(issue.comments[0]).toContain('Brake threshold');
    expect(issue.comments[0]).toContain('such as “brake threshold from 1.2 s to 1.1 s”');
  });

  it('does not repeat a comment while the answer is the same', async () => {
    const issue = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
    await ruleStep(f.deps, issue.key);
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'answered', commented: false });
    expect(issue.comments).toHaveLength(1);
    issue.fields.summary = 'Brake much later';
    issue.fields.description = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Change the brake threshold from 1.2 s to 0.9 s.' }] }] };
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ newRuns: 20, commented: true });
    expect(issue.comments).toHaveLength(2);
  });

  it('gives the state of an update that is tracked, and leaves the panel to show it', async () => {
    const { issueKey } = (await f.store.getUpdate('U-102'))!;
    expect(await ruleStep(f.deps, issueKey)).toMatchObject({ status: 'tracked', newRuns: 9, commented: false });
    expect(f.jira.byKey(issueKey).comments).toEqual([]);
  });

  it('stays silent on a work item Warrant has just written, before the update behind it is saved', async () => {
    const issue = f.jira.write('U-109 · Brake later', 'Change: Brake threshold (aeb.ttc_brake_s) 1.2 s to 1.1 s.');
    issue.properties['warrant-op'] = { operationId: 'op-1' };
    expect(await ruleStep(f.deps, issue.key)).toEqual({ status: 'tracked', headline: 'Warrant created this work item.', newRuns: 0, commented: false });
    expect(issue.comments).toEqual([]);
  });

  it('answers for every approval that has the value, the own ones first', async () => {
    const made = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
    if (!made.ok) throw new Error('errors' in made ? made.errors.join() : 'no approval');
    const issue = f.jira.write('Warn earlier', 'Change the warning lead time to 2.4 s.');
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'answered', newRuns: 44 });
    const [comment] = issue.comments;
    expect(comment!.split('\n').filter((l) => /tests? still count/i.test(l)).slice(1)).toEqual([
      'Sample N1 van AEBS approval (fictional): No test still counts: drive all 44 runs again.',
      'Sample M1 AEBS approval (fictional): All 10 tests still count. All 10 of these tests count because an engineer accepted an assumption, not because of runs on the new values.',
    ]);
  });

  it('answers only for the vehicle that has the value the text starts from', async () => {
    const made = await createApproval(f.deps, PLAN, exampleTruck(), '2026-12-19', null);
    if (!made.ok) throw new Error('setup');
    const issue = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'answered', newRuns: 9 });
    expect(issue.comments[0]).not.toContain('truck');
    const truck = f.jira.write('Brake later', 'Change the brake threshold from 1.6 s to 1.5 s.');
    expect(await ruleStep(f.deps, truck.key)).toMatchObject({ status: 'answered', newRuns: 10 });
    // With a start no vehicle has, nobody can tell which one is meant, so both are answered and the difference is named.
    const neither = f.jira.write('Brake later', 'Change the brake threshold from 1.4 s to 1.1 s.');
    expect(await ruleStep(f.deps, neither.key)).toMatchObject({ status: 'answered', newRuns: 19 });
    expect(neither.comments[0]).toContain('The request says Brake threshold is 1.4 s today.');
  });

  describe('with a van whose brake threshold is split in two', () => {
    beforeEach(async () => {
      const made = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
      if (!made.ok) throw new Error('setup');
    });

    it('asks for the value of each approval, with an example that would be read', async () => {
      const issue = f.jira.write('Lower the brake threshold', 'Lower it by 0.1 s.');
      expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'value-needed', commented: true });
      expect(issue.comments[0]!.split('\n')).toEqual([
        'Warrant: this text names a braking value, but no new value that can be read with certainty.',
        'Sample N1 van AEBS approval (fictional): “brake threshold” fits Brake threshold, cars and Brake threshold, crossing.',
        'Sample M1 AEBS approval (fictional): Brake threshold: The text gives no value.',
        'Write the new value, such as “brake threshold, cars from 1.3 s to 1.2 s”, and Warrant can say which braking tests still count.',
      ]);
      const followed = f.jira.write('Lower the brake threshold', 'Change the brake threshold, cars from 1.3 s to 1.2 s.');
      expect(await ruleStep(f.deps, followed.key)).toMatchObject({ status: 'answered' });
    });

    it('says for which approval there is no answer, beside the one that has one', async () => {
      const issue = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
      expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'answered', newRuns: 9 });
      expect(issue.comments[0]).toContain('Sample N1 van AEBS approval (fictional): no answer. “brake threshold” fits Brake threshold, cars and Brake threshold, crossing.');
    });
  });

  it('does not use the sample where nobody loaded it', async () => {
    f = fakeDeps();
    const issue = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
    expect(await ruleStep(f.deps, issue.key)).toMatchObject({ status: 'no-braking-change', commented: false });
  });

  it('fails in words for a work item the user of the rule cannot open', async () => {
    await expect(ruleStep(f.deps, 'KAN-999')).rejects.toThrow('KAN-999');
  });
});
