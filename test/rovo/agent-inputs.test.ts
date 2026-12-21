import { describe, expect, it } from 'vitest';
import { createRetestTasks, explainCase, getUpdateEvidence, listUpdates, mapParameter, planRetestTasks, previewChange } from '../../src/rovo/answers';
import { MODELED_CASES } from '../../src/engine/regulation';
import { SAMPLE_PARAMETERS } from '../../src/sample/aeb-sample';
import { matchCases, matchParameter, numberFrom, updateNumber } from '../../src/rovo/inputs';
import { loadSample } from '../../src/sample/loader';
import { confirmTasks } from '../../src/tasks/confirm';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return f;
}
const ok = <T extends object>(r: T | { error: string }): T => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('words an agent passes on', () => {
  it.each([
    ['U-102', 'U-102'],
    ['u102', 'U-102'],
    ['update 102', 'U-102'],
    ['KAN-2', undefined],
  ])('update "%s"', (text, id) => {
    expect(updateNumber(text)).toBe(id);
  });

  it.each([
    ['brake threshold', 'aeb.ttc_brake_s'],
    ['the braking threshold', 'aeb.ttc_brake_s'],
    ['TTC', 'aeb.ttc_brake_s'],
    ['aeb.warn_lead_s', 'aeb.warn_lead_s'],
    ['warning lead time', 'aeb.warn_lead_s'],
    ['max speed', 'aeb.max_speed_kph'],
    ['steering angle', undefined],
  ])('parameter "%s"', (text, key) => {
    expect(matchParameter(text, SAMPLE_PARAMETERS)).toBe(key);
  });

  it.each([
    ['0.9 s', 's', 0.9],
    ['900 ms', 's', 0.9],
    ['0,9 s', 's', 0.9],
    ['0.9', 's', 0.9],
    [0.9, 's', 0.9],
    ['80 km/h', 'km/h', 80],
    ['80 km/h', 's', NaN],
    ['0.9 or 1.0', 's', NaN],
  ])('value %j in %s', (value, unit, expected) => {
    expect(numberFrom(value, unit)).toBe(expected);
  });

  it('does not take "unladen" for fully loaded', () => {
    expect(matchCases('stationary 60 unladen', MODELED_CASES).map((c) => c.id)).toEqual(['stat-ro-60']);
    expect(matchCases('stationary 60 unloaded', MODELED_CASES).map((c) => c.id)).toEqual(['stat-ro-60']);
    expect(matchCases('stationary 60 fully laden', MODELED_CASES).map((c) => c.id)).toEqual(['stat-mm-60']);
  });

  it('works end to end from plain words', async () => {
    const f = await loaded();
    expect(ok(await previewChange(f.deps, { update: 'U102', parameter: 'brake threshold', value: '0.9 seconds' }))).toMatchObject({
      parameter: 'Brake threshold (aeb.ttc_brake_s)',
      previewValue: '0.9 s',
      newRunsNeeded: { saved: 9, preview: 20 },
    });
    expect(ok(await mapParameter(f.deps, { update: '102', parameter: 'warning lead' }))).toMatchObject({ valueBeforeTheUpdate: '2 s' });
  });

  it('previews a braking value on an update that changes none', async () => {
    const f = await loaded();
    expect(ok(await previewChange(f.deps, { update: 'U-101', value: '1.1' }))).toMatchObject({ newRunsNeeded: { saved: 0, preview: 9 } });
  });
});

describe('a question asked from a re-test task', () => {
  it('uses the update and the test the task is for', async () => {
    const f = await loaded();
    await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['stat-ro-60'] });
    const context = { jira: { issueKey: 'KAN-3' } };
    expect(ok(await getUpdateEvidence(f.deps, { context }))).toMatchObject({ update: 'U-102' });
    expect(ok(await explainCase(f.deps, { context }))).toMatchObject({ update: 'U-102', caseId: 'stat-ro-60' });
  });
});

describe('creating re-test tasks from chat', () => {
  it('first says what it would do and creates nothing', async () => {
    const f = await loaded();
    const plan = ok(await planRetestTasks(f.deps, { update: 'U-102' }));
    expect(plan).toMatchObject({
      update: 'U-102',
      revision: 2,
      tasksToCreate: 5,
      whatHappens:
        'Create 5 re-test tasks in space KAN: Stationary car, 60 km/h, driver only; Moving car, 30 km/h, fully loaded; Moving car, 60 km/h, fully loaded; Moving car, 30 km/h, driver only; Moving car, 60 km/h, driver only',
      ask: expect.stringContaining('call create-retest-tasks with the confirmation code and whatHappens exactly as above') as string,
    });
    expect(plan.cases).toHaveLength(5);
    expect(f.jira.issues).toHaveLength(2);
  });

  it('creates the tasks with the code from that answer', async () => {
    const f = await loaded();
    const { confirmationCode, whatHappens } = ok(await planRetestTasks(f.deps, { update: 'U-102' }));
    const done = ok(await createRetestTasks(f.deps, { update: 'U-102', confirmationCode, whatHappens }));
    expect(done).toMatchObject({ revision: 2, results: expect.arrayContaining(['Stationary car, 60 km/h, driver only: created as KAN-3']) });
    expect(f.jira.issues).toHaveLength(7);
  });

  it('creates nothing when the review card says something else than what happens', async () => {
    const f = await loaded();
    const { confirmationCode, whatHappens } = ok(await planRetestTasks(f.deps, { update: 'U-102' }));
    for (const shown of [undefined, 'Create one task', whatHappens.replace('5 re-test tasks', '1 re-test task')]) {
      expect(await createRetestTasks(f.deps, { update: 'U-102', confirmationCode, whatHappens: shown })).toEqual({ error: `What happens must be exactly "${whatHappens}", so that the user sees on the review card what is written to Jira.` });
    }
    expect(f.jira.issues).toHaveLength(2);
  });

  it('refuses to create without a plan', async () => {
    const f = await loaded();
    expect(await createRetestTasks(f.deps, { update: 'U-102' })).toMatchObject({ error: expect.stringContaining('plan-retest-tasks') });
    expect(f.jira.issues).toHaveLength(2);
  });

  it('creates only the tests of a limited plan', async () => {
    const f = await loaded();
    const { confirmationCode, whatHappens } = ok(await planRetestTasks(f.deps, { update: 'U-102', cases: 'moving car 30' }));
    ok(await createRetestTasks(f.deps, { update: 'U-102', cases: 'moving car 30', confirmationCode, whatHappens }));
    expect(f.jira.issues).toHaveLength(4);
    expect(await createRetestTasks(f.deps, { update: 'U-102', confirmationCode })).toMatchObject({ error: expect.any(String) });
  });

  it('refuses a guessed code, and one given before the update changed', async () => {
    const f = await loaded();
    const { confirmationCode } = ok(await planRetestTasks(f.deps, { update: 'U-102' }));
    expect(await createRetestTasks(f.deps, { update: 'U-102', confirmationCode: 'yes' })).toMatchObject({ error: expect.stringContaining('confirmation code') });
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect(await createRetestTasks(f.deps, { update: 'U-102', confirmationCode })).toMatchObject({ error: expect.stringContaining('confirmation code') });
    expect(f.jira.issues).toHaveLength(2);
  });

  it('can be limited to some tests', async () => {
    const f = await loaded();
    const plan = ok(await planRetestTasks(f.deps, { update: 'U-102', cases: 'moving car 30' }));
    expect(plan.cases.map((c) => c.caseId)).toEqual(['mov-mm-30', 'mov-ro-30']);
  });

  it('is only for people who can edit the update', async () => {
    const f = await loaded();
    f.jira.readOnly.add((await f.store.getUpdate('U-102'))!.issueId);
    expect(await planRetestTasks(f.deps, { update: 'U-102' })).toEqual({ error: 'Only people who can edit KAN-2 can create its re-test tasks.' });
  });

  it('says when no test needs a task', async () => {
    const f = await loaded();
    expect(await planRetestTasks(f.deps, { update: 'U-101' })).toEqual({ error: 'No test of U-101 revision 1 needs a re-test.' });
  });
});

describe('updates people added', () => {
  it('are listed with their own title', async () => {
    const f = await loaded();
    const list = await listUpdates(f.deps);
    expect(list.updates.map((u) => u.summary)).toEqual(['Infotainment theme and media app update', 'AEB brake threshold change']);
  });
});
