import { describe, expect, it } from 'vitest';
import { MODELED_CASES } from '../../src/engine/regulation';
import { checkReleaseAnswer, compareWays, explainCase, getUpdateEvidence, listUpdates, mapParameter, previewChange } from '../../src/rovo/answers';
import { matchCases } from '../../src/rovo/inputs';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { confirmTasks } from '../../src/tasks/confirm';
import { createUpdate } from '../../src/updates/create';
import { PLAN, fakeDeps } from '../fakes/deps';

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return f;
}
type Loaded = Awaited<ReturnType<typeof loaded>>;
const issueOf = async (f: Loaded, id: string) => (await f.store.getUpdate(id))!;
const NOT_OPEN = { error: 'There is no update with that name that you can open in Jira.' };

describe('ways to close the open cases', () => {
  it('gives the same numbers as the page, and says what they are not', async () => {
    const f = await loaded();
    const answer = await compareWays(f.deps, { update: 'U-102' });
    if ('error' in answer) throw new Error(answer.error);
    expect(answer).toMatchObject({ update: 'U-102', revision: 2, newRunsNeeded: 9, leavingOneChangeOut: [] });
    expect(answer.studies).toEqual([
      {
        value: 'Brake threshold',
        range: '1.1 to 1.2 s',
        casesItWouldHaveToCover: expect.arrayContaining(['Moving car, 60 km/h, maximum mass']) as string[],
        runsSaved: 9,
        runsLeft: 0,
      },
    ]);
    expect(answer.note).toContain('not advice');
  });

  it('does not answer for an update the viewer cannot open', async () => {
    const f = await loaded();
    f.jira.hidden.add((await issueOf(f, 'U-102')).issueId);
    expect(await compareWays(f.deps, { update: 'U-102' })).toEqual(NOT_OPEN);
  });
});

describe('several updates in one release', () => {
  const withWarning = async () => {
    const f = await loaded();
    await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title: 'Earlier warning', edits: { 'aeb.warn_lead_s': 2.2 }, components: {}, retryOf: null });
    return f;
  };

  it('reads the updates out of plain words and gives the same numbers as the page', async () => {
    const f = await withWarning();
    const answer = await checkReleaseAnswer(f.deps, { updates: 'U-102 and 103' });
    expect(answer).toMatchObject({
      alone: [
        { update: 'U-102', supportedCases: 5, newRunsNeeded: 9 },
        { update: 'U-103', supportedCases: 10, newRunsNeeded: 0 },
      ],
      inOneRelease: { supportedCases: 0, newRunsNeeded: 20, casesThatLoseEvidenceOnlyTogether: { length: 5 } },
      saved: false,
    });
  });

  it('finds updates by their work item too', async () => {
    const f = await withWarning();
    expect(await checkReleaseAnswer(f.deps, { updates: 'KAN-2, KAN-3' })).toMatchObject({ inOneRelease: { supportedCases: 0 } });
  });

  it('asks for names when fewer than two are given, and hides what the viewer cannot open', async () => {
    const f = await withWarning();
    expect(await checkReleaseAnswer(f.deps, { updates: 'U-102' })).toEqual({ error: 'Name at least two updates. You can open U-101, U-102 and U-103.' });
    f.jira.hidden.add((await issueOf(f, 'U-103')).issueId);
    const answer = await checkReleaseAnswer(f.deps, { updates: 'U-102, U-103' });
    expect(answer).toEqual({ error: 'There is no update U-103 that you can open in Jira.' });
  });

  it('gives the contradiction instead of an answer', async () => {
    const f = await loaded();
    await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title: 'Earlier still', edits: { 'aeb.ttc_brake_s': 1.0 }, components: {}, retryOf: null });
    expect(await checkReleaseAnswer(f.deps, { updates: 'U-102, U-103' })).toMatchObject({
      contradictions: ['Brake threshold: 1.1 s in U-102, 1 s in U-103'],
      note: expect.stringContaining('cannot'),
    });
  });
});

describe('list updates', () => {
  it('gives each update with its revision and the open work', async () => {
    const f = await loaded();
    expect(await listUpdates(f.deps)).toMatchObject({
      updates: [
        { update: 'U-101', issue: 'KAN-1', revision: 1, supportedCases: 10, openCases: 0, newRunsNeeded: 0 },
        { update: 'U-102', issue: 'KAN-2', revision: 2, supportedCases: 5, openCases: 5, newRunsNeeded: 9 },
      ],
    });
  });

  it('leaves out updates whose issue the viewer cannot open', async () => {
    const f = await loaded();
    f.jira.hidden.add((await issueOf(f, 'U-102')).issueId);
    const answer = await listUpdates(f.deps);
    expect(JSON.stringify(answer)).not.toContain('U-102');
    expect(JSON.stringify(answer)).not.toContain('KAN-2');
  });

  it('says so when nothing is loaded', async () => {
    expect(await listUpdates(fakeDeps().deps)).toEqual({ updates: [], note: 'No update is loaded, or you cannot open any of them.' });
  });
});

describe('update evidence', () => {
  it('matches the page: states, reasons and sources for every case', async () => {
    const f = await loaded();
    const answer = await getUpdateEvidence(f.deps, { update: 'u-102' });
    if ('error' in answer) throw new Error(answer.error);
    expect(answer).toMatchObject({ update: 'U-102', issue: 'KAN-2', revision: 2, newRunsNeeded: 9 });
    expect(answer.changes).toEqual(['Brake threshold (aeb.ttc_brake_s): 1.2 s to 1.1 s']);
    expect(answer.cases).toHaveLength(10);
    expect(answer.cases.find((c) => c.caseId === 'stat-mm-60')).toMatchObject({
      state: 'Keeps evidence',
      sources: ['SAMPLE-LAB-0021', 'SAMPLE-LAB-0022'],
    });
    expect(answer.cases.find((c) => c.caseId === 'stat-mm-40')).toMatchObject({ assumption: 'EQ-1 (Brake threshold 1–1.2 s)' });
  });

  it('accepts the Jira issue key and the issue the user is looking at', async () => {
    const f = await loaded();
    expect(await getUpdateEvidence(f.deps, { update: 'KAN-2' })).toMatchObject({ update: 'U-102' });
    expect(await getUpdateEvidence(f.deps, { context: { jira: { issueKey: 'KAN-2' } } })).toMatchObject({ update: 'U-102' });
  });

  it('cites a re-test task only when the viewer can open it, with its Jira status', async () => {
    const f = await loaded();
    await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['mov-mm-30', 'mov-mm-60'] });
    const tasks = await f.store.listTasks('U-102');
    f.jira.hidden.add(tasks.find((t) => t.caseId === 'mov-mm-60')!.issueId);
    const answer = await getUpdateEvidence(f.deps, { update: 'U-102' });
    if ('error' in answer) throw new Error(answer.error);
    expect(answer.cases.find((c) => c.caseId === 'mov-mm-30')!.retestTask).toBe('KAN-3 (To Do)');
    expect(answer.cases.find((c) => c.caseId === 'mov-mm-60')!.retestTask).toBeUndefined();
  });

  it('answers the same for a hidden update and one that does not exist', async () => {
    const f = await loaded();
    f.jira.hidden.add((await issueOf(f, 'U-102')).issueId);
    expect(await getUpdateEvidence(f.deps, { update: 'U-102' })).toEqual(NOT_OPEN);
    expect(await getUpdateEvidence(f.deps, { update: 'U-999' })).toEqual(NOT_OPEN);
  });

  it('asks which update when several are open and none is named', async () => {
    const f = await loaded();
    expect(await getUpdateEvidence(f.deps, {})).toEqual({ error: 'Which update? You can open U-101 and U-102.' });
  });
});

describe('explain one case', () => {
  it('finds a case from plain words and gives the runs behind its state', async () => {
    const f = await loaded();
    const answer = await explainCase(f.deps, { update: 'U-102', case: 'stationary car at 60 km/h in running order' });
    if ('error' in answer) throw new Error(answer.error);
    expect(answer).toMatchObject({ caseId: 'stat-ro-60', state: 'Needs new runs', revision: 2 });
    expect(answer.why).toBe('Only one passing run matches the new build; R152 6.10 needs two.');
    expect(answer.evidence.find((e) => e.source === 'SAMPLE-LAB-0023')).toMatchObject({ passed: true, differences: [] });
    expect(answer.evidence.find((e) => e.source === 'SAMPLE-LAB-0011')).toMatchObject({
      differences: ['aeb.ttc_brake_s: 1.2 s in the run, 1.1 s in the new build'],
    });
  });

  it('asks back when the words fit more than one case', async () => {
    const f = await loaded();
    expect(await explainCase(f.deps, { update: 'U-102', case: 'stationary 60' })).toEqual({
      error: 'More than one case fits: stat-mm-60 (Stationary car, 60 km/h, maximum mass); stat-ro-60 (Stationary car, 60 km/h, running order).',
    });
    expect(await explainCase(f.deps, { update: 'U-102', case: 'cyclist' })).toMatchObject({
      error: expect.stringContaining('No modeled case fits'),
    });
  });
});

describe('matching a case from words', () => {
  it.each([
    ['stat-mm-40', ['stat-mm-40']],
    ['Moving car, 30 km/h, maximum mass', ['mov-mm-30']],
    ['42 stationary', ['stat-ro-42']],
    ['moving target 60 fully laden', ['mov-mm-60']],
    ['stationary 50', []],
  ])('%s', (words, ids) => {
    expect(matchCases(words, MODELED_CASES).map((c) => c.id)).toEqual(ids);
  });
});

describe('preview a change', () => {
  it('compares a value with the saved revision and saves nothing', async () => {
    const f = await loaded();
    const answer = await previewChange(f.deps, { update: 'U-102', value: '0.9 s' });
    if ('error' in answer) throw new Error(answer.error);
    expect(answer).toMatchObject({
      update: 'U-102',
      comparedWithRevision: 2,
      parameter: 'Brake threshold (aeb.ttc_brake_s)',
      savedValue: '1.1 s',
      previewValue: '0.9 s',
      newRunsNeeded: { saved: 9, preview: 20 },
      saved: false,
    });
    expect(answer.casesThatLoseEvidence).toHaveLength(5);
    expect(answer.casesThatGainEvidence).toEqual([]);
    expect((await f.store.getUpdate('U-102'))!.currentRevision).toBe(2);
  });

  it('rejects a value outside the bounds, text, and an unknown parameter', async () => {
    const f = await loaded();
    expect(await previewChange(f.deps, { update: 'U-102', value: 9 })).toEqual({
      error: 'Brake threshold must be a number between 0.6 and 1.8 s.',
    });
    expect(await previewChange(f.deps, { update: 'U-102', value: 'soon' })).toMatchObject({ error: expect.any(String) });
    expect(await previewChange(f.deps, { update: 'U-102', parameter: 'tyre pressure', value: 1 })).toEqual({
      error: 'tyre pressure cannot be previewed. Use brake threshold, warning lead time, highest active speed.',
    });
  });
});

describe('map a parameter', () => {
  it('lists the ranges and the changed values that need the fewest new runs', async () => {
    const f = await loaded();
    const answer = await mapParameter(f.deps, { update: 'U-102' });
    if ('error' in answer) throw new Error(answer.error);
    expect(answer.ranges).toEqual([
      { values: 'from 0.6 s up to but not including 1 s', supportedCases: 0, newRunsNeeded: 20, casesOnHold: 0 },
      { values: 'from 1 s up to but not including 1.1 s', supportedCases: 5, newRunsNeeded: 10, casesOnHold: 0 },
      { values: 'exactly 1.1 s', supportedCases: 5, newRunsNeeded: 9, casesOnHold: 0 },
      { values: 'above 1.1 s and below 1.2 s', supportedCases: 5, newRunsNeeded: 10, casesOnHold: 0 },
      { values: 'exactly 1.2 s', supportedCases: 10, newRunsNeeded: 0, casesOnHold: 0 },
      { values: 'above 1.2 s up to 1.8 s', supportedCases: 0, newRunsNeeded: 20, casesOnHold: 0 },
    ]);
    expect(answer.fewestNewRuns).toEqual({ newRunsNeeded: 9, values: ['exactly 1.1 s'] });
    expect(answer.valueBeforeTheUpdate).toBe('1.2 s');
  });
});
