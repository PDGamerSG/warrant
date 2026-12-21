// What a team sees around an update: the overview, the test plan, the history, the
// workflow rule, the daily check and the posted assessment.

import { describe, expect, it } from 'vitest';
import { addAssumption, withdrawAssumption } from '../../src/approvals/assumptions';
import { exampleApproval } from '../../src/approvals/example';
import { checkApproval, createApproval } from '../../src/approvals/setup';
import type { UpdateResult } from '../../src/engine/types';
import { importRuns } from '../../src/evidence/import';
import { parseRunRows } from '../../src/evidence/run-row';
import { saveAssessment } from '../../src/records/assessment';
import { postAssessment } from '../../src/records/post';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { confirmTasks } from '../../src/tasks/confirm';
import { openUpdate, visibleUpdates } from '../../src/updates/access';
import { createUpdate } from '../../src/updates/create';
import { mayMoveOn, workflowAnswer } from '../../src/updates/gate';
import { overview } from '../../src/updates/overview';
import { loadReview } from '../../src/updates/review';
import { saveRevision } from '../../src/updates/revisions';
import { dailyCheck } from '../../src/updates/watch';
import { toHistory } from '../../src/view/history';
import { toTestPlan } from '../../src/view/test-plan';
import { PLAN, fakeDeps } from '../fakes/deps';

const ANSWERS = {
  otherSystems: 'Lane keeping reviewed separately.',
  changesFunctions: 'no' as const,
  changesApprovalParameter: 'yes' as const,
  changesInformationPackage: 'yes' as const,
  rxswinAfter: 'R152-SAMPLE-0002',
  affectsType: 'yes' as const,
  approvalSought: 'yes' as const,
  rationale: 'The brake threshold is approval relevant.',
  authorityStatus: 'notified-pending' as const,
  authorityReference: '',
};

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const review = async (id = 'U-102') => (await loadReview(f.store, id))!;
  const assess = async (id = 'U-102') => {
    const { vector } = await review(id);
    return saveAssessment(f.deps, { updateId: id, revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers: ANSWERS });
  };
  return { ...f, review, assess };
}

/** The lab sheet of an update with every run passing. */
async function drivenSheet(f: Awaited<ReturnType<typeof loaded>>, id: string) {
  const r = await f.review(id);
  const [header, ...rows] = toTestPlan(r.result, r.input).sheet.split('\n');
  const columns = header!.split(',');
  const filled = rows.map((row, i) => {
    // The variant holds commas and is quoted, so fill from the right of it.
    const c = r.input.approval.cases.find((x) => row.startsWith(`${x.id},`))!;
    const values: Record<string, string> = {
      case: c.id,
      build: r.revision.buildId,
      variant: `"${r.input.approval.vehicleVariant}"`,
      test_plan: r.input.approval.testPlanRevision,
      subject_kph: String(c.subjectSpeed.nominal),
      target_kph: c.targetSpeed ? String(c.targetSpeed.nominal) : '',
      load: c.load,
      lateral_offset_m: '0.05',
      approach_s: '3',
      ttc_start_s: '4.5',
      surface: 'dry',
      slope_pct: '0.2',
      ambient_c: '12',
      light_lux: '15000',
      fuel_pct: '80',
      impact_kph: '0',
      warning_timing: 'pass',
      warning_modes: 'pass',
      braking_demand: 'pass',
      activation: 'pass',
      date: '2026-12-01',
      source: `LAB-${id}-${i + 1}`,
    };
    return columns.map((k) => values[k]).join(',');
  });
  return [header, ...filled].join('\n');
}

describe('the plan for the test track', () => {
  it('groups the runs by load, then target, then speed', async () => {
    const r = await (await loaded()).review();
    const plan = toTestPlan(r.result, r.input);
    expect(plan.runs).toBe(9);
    expect(plan.blocks.map((b) => [b.title, b.runs, b.items.map((i) => i.caseId)])).toEqual([
      ['Driver only, car-to-car tests', 5, ['stat-ro-60', 'mov-ro-30', 'mov-ro-60']],
      ['Fully loaded, car-to-car tests', 4, ['mov-mm-30', 'mov-mm-60']],
    ]);
    expect(plan.blocks[0]!.items[0]).toMatchObject({ runs: 1, subject: '58 to 60 km/h', target: 'standing car', limitKph: 35 });
    expect(plan.blocks[0]!.items[1]).toMatchObject({ runs: 2, subject: '30 to 32 km/h', target: 'car driving ahead at 18 to 20 km/h', limitKph: 0 });
  });

  it('gives the lab a sheet that closes every test when it comes back passed', async () => {
    const f = await loaded();
    const sheet = await drivenSheet(f, 'U-102');
    const outcome = await importRuns(f.deps, SAMPLE_CATALOG, sheet);
    expect(outcome.ok && outcome.imported).toHaveLength(9);
    const { result, input } = await f.review();
    expect(result.counts['needs-evidence']).toBe(0);
    expect(toTestPlan(result, input)).toEqual({ runs: 0, blocks: [], sheet: '' });
  });

  it('changes the load once and the target as rarely as possible, whatever is open', async () => {
    const made = checkApproval(exampleApproval(), '2026-12-19');
    if (!made.ok) throw new Error('the example should be accepted');
    const { cases } = made.catalog.approval;
    const input = { ...(await (await loaded()).review()).input, approval: made.catalog.approval };
    const kinds = ['stationary-car', 'moving-car', 'crossing-pedestrian', 'crossing-bicycle'] as const;
    const orders = (list: string[]): string[][] => (list.length < 2 ? [list] : list.flatMap((x) => orders(list.filter((y) => y !== x)).map((rest) => [x, ...rest])));
    const changes = (sequence: string[]) => sequence.filter((x, i) => i > 0 && x !== sequence[i - 1]).length;

    for (let mask = 1; mask < 256; mask += 1) {
      const open = (load: string, at: number) => kinds.filter((_, i) => mask & (1 << (i + at)));
      const [light, heavy] = [open('running-order', 0), open('max-mass', 4)];
      const wanted = new Set(cases.filter((c) => (c.load === 'running-order' ? light : heavy).includes(c.scenario)).map((c) => c.id));
      const result = { cases: cases.map((c) => ({ caseId: c.id, state: 'needs-evidence', runsNeeded: wanted.has(c.id) ? 2 : 0 })) } as unknown as UpdateResult;
      const driven = toTestPlan(result, input).blocks.flatMap((b) => b.items.map((i) => ({ load: b.load, scenario: cases.find((c) => c.id === i.caseId)!.scenario })));
      const best = Math.min(...orders(light).flatMap((a) => orders(heavy).map((b) => changes([...a, ...b]))));
      expect(changes(driven.map((d) => d.scenario))).toBe(best);
      expect(changes(driven.map((d) => d.load))).toBe(light.length > 0 && heavy.length > 0 ? 1 : 0);
    }
  });

  it('tells the lab what is still empty when the sheet comes back unfilled', async () => {
    const r = await (await loaded()).review();
    const parsed = parseRunRows(toTestPlan(r.result, r.input).sheet, { cases: r.input.approval.cases, builds: r.input.evidence.builds, today: '2026-12-01' });
    expect(!parsed.ok && parsed.errors[0]).toBe('Row 1, subject_kph: expected a number from 0 to 200, got "".');
  });
});

/** A second approval, and an update assessed against it. */
async function withVan(f: Awaited<ReturnType<typeof loaded>>) {
  const van = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
  if (!van.ok) throw new Error('the example should be accepted');
  const { catalog } = (await f.store.getApproval(van.approvalId))!;
  const update = await createUpdate(f.deps, PLAN, catalog, { title: 'Earlier crossing brake', edits: { 'aeb.crossing_ttc_s': 1.1 }, components: {}, retryOf: null });
  if (!update.ok) throw new Error(update.error);
  return { van, update };
}

describe('the overview', () => {
  it('shows every update the viewer can open, with its answer and its assessment', async () => {
    const f = await loaded();
    await f.assess();
    const { rows, total } = await overview(f.deps);
    expect(total).toBe(2);
    expect(rows.map((r) => [r.updateId, r.kept, r.total, r.runsNeeded, r.assessment?.status ?? null, r.settled]).sort()).toEqual([
      ['U-101', 10, 10, 0, null, false],
      ['U-102', 5, 10, 9, 'current', false],
    ]);
    f.jira.hidden.add(f.jira.byKey('KAN-2').id);
    expect((await overview(f.deps)).rows.map((r) => r.updateId)).toEqual(['U-101']);
  });

  it('hides an update when the approval behind it is hidden', async () => {
    const f = await loaded();
    const { van, update } = await withVan(f);
    expect((await overview(f.deps)).rows).toHaveLength(3);
    f.jira.hidden.add(f.jira.byKey(van.issueKey).id);
    expect((await overview(f.deps)).rows).toHaveLength(2);
    expect(await visibleUpdates(f.deps, await f.store.listUpdates())).toHaveLength(2);
    expect(await openUpdate(f.deps, update.updateId)).toEqual({ ok: false, error: 'You cannot open the Jira issue behind approval A-1. Ask for access to its space.' });
  });
});

describe('the workflow rule', () => {
  it('holds an update until its tests are closed and its assessment is current', async () => {
    const f = await loaded();
    const id = f.jira.byKey('KAN-2').id;
    expect(await mayMoveOn(f.store, id)).toEqual({
      allowed: false,
      why: 'Warrant: U-102 cannot move on. 5 tests are still open and 9 new runs are needed; no UN R156 assessment is saved.',
    });
    await f.assess();
    await importRuns(f.deps, SAMPLE_CATALOG, await drivenSheet(f, 'U-102'));
    expect(await mayMoveOn(f.store, id)).toMatchObject({ why: expect.stringContaining('The assessment is out of date. U-102-A1: Evidence was added after this assessment.') });
    await f.assess();
    expect(await workflowAnswer(f.store, { issue: { id } })).toEqual({ result: true });
  });

  it('holds a re-test task until its test is closed, and ignores other work items', async () => {
    const f = await loaded();
    await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['stat-ro-60'] });
    const id = f.jira.byKey('KAN-3').id;
    expect(await workflowAnswer(f.store, { issue: { id } })).toEqual({
      result: false,
      errorMessage: 'Warrant: Stationary car, 60 km/h, driver only is still open for U-102 (needs new runs). Add the result of the re-test in Warrant first.',
    });
    await importRuns(f.deps, SAMPLE_CATALOG, await drivenSheet(f, 'U-102'));
    expect(await workflowAnswer(f.store, { issue: { id } })).toEqual({ result: true });
    expect(await workflowAnswer(f.store, { issue: { id: '999' } })).toEqual({ result: true });
    expect(await workflowAnswer(f.store, undefined)).toEqual({ result: true });
  });

  it('says so when the approval behind an update was deleted, and still holds it', async () => {
    const f = await loaded();
    const { update, van } = await withVan(f);
    const id = f.jira.byKey(update.issueKey).id;
    const held = await workflowAnswer(f.store, { issue: { id } }, false, f.jira);
    expect(held).toMatchObject({ result: false, errorMessage: expect.stringContaining('cannot move on') });
    f.jira.deleted.add(f.jira.byKey(van.issueKey).id);
    expect(await workflowAnswer(f.store, { issue: { id } }, false, f.jira)).toMatchObject({ result: false, errorMessage: expect.stringContaining(`${van.issueKey}, the approval ${update.updateId} was assessed against, was deleted in Jira`) });
  });
});

describe('the daily check', () => {
  const DAY = 86_400_000;
  async function withExpiring() {
    const f = await loaded();
    await addAssumption(f.deps, SAMPLE_CATALOG, {
      parameter: 'aeb.ttc_brake_s',
      lo: 1.0,
      hi: 1.2,
      caseIds: ['mov-mm-30', 'mov-mm-60'],
      basis: 'Study CS-21: moving targets unchanged.',
      expiresAt: '2026-12-20',
    });
    return { ...f, comments: () => f.jira.byKey('KAN-2').comments };
  }

  it('says once that an assumption is about to end, and once that it did', async () => {
    const f = await withExpiring();
    expect(await dailyCheck(f.deps)).toEqual({ checked: 2, commented: [], failed: [] });
    f.advance(6 * DAY); // 7 December: 13 days before the end
    expect((await dailyCheck(f.deps)).commented).toEqual(['U-102']);
    expect(f.comments()).toEqual(['Warrant: assumption EQ-101 ends after 2026-12-20. 2 tests of U-102 rest on it and will then need new runs.']);
    f.advance(DAY);
    expect((await dailyCheck(f.deps)).commented).toEqual([]);
    f.advance(13 * DAY); // 21 December: the day after
    expect((await dailyCheck(f.deps)).commented).toEqual(['U-102']);
    expect(f.comments()[1]).toBe(
      [
        'Warrant: the answer for U-102 revision 2 changed although nobody changed the update. An assumption started or ended.',
        'Moving car, 30 km/h, fully loaded: Still counts, by assumption before, Needs new runs now.',
        'Moving car, 60 km/h, fully loaded: Still counts, by assumption before, Needs new runs now.',
      ].join('\n'),
    );
  });

  describe('for a release with a date in Jira', () => {
    const JANUARY = { id: '502', name: '2027.01', releaseDate: '2027-01-15' };
    const planned = async (...ids: string[]) => {
      const f = await loaded();
      for (const id of ids) f.jira.issues.find((i) => i.key === id)!.fields.fixVersions = [JANUARY];
      const comments = (key: string) => f.jira.byKey(key).comments;
      const check = async (day: string) => {
        f.advance(Date.parse(`${day}T09:00:00Z`) - f.deps.nowMs());
        return (await dailyCheck(f.deps)).commented;
      };
      return { ...f, comments, check };
    };

    it('says two weeks ahead by when driving has to start, and once more when that day has passed', async () => {
      const f = await planned('KAN-2');
      expect(await f.check('2026-12-22')).toEqual([]);
      expect(await f.check('2026-12-23')).toEqual(['U-102']);
      expect(f.comments('KAN-2')).toEqual([
        'Warrant: release 2027.01 is planned for 2027-01-15. Its 9 new runs take 2 days on the track at 6 runs a day, and the report 5 working days. Driving has to start by 2027-01-06.',
      ]);
      expect(await f.check('2027-01-06')).toEqual([]);
      expect(await f.check('2027-01-07')).toEqual(['U-102']);
      expect(f.comments('KAN-2')[1]).toBe(
        'Warrant: release 2027.01 is planned for 2027-01-15, and 9 new runs are still missing. The last day to start driving was 2027-01-06. The date, the runs and the report no longer fit together.',
      );
      expect(await f.check('2027-01-08')).toEqual([]);
    });

    it('counts the runs of everything in the release, and speaks on the updates that need runs', async () => {
      const f = await planned('KAN-1', 'KAN-2');
      expect(await f.check('2026-12-23')).toEqual(['U-102']);
      const both = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title: 'Earlier warning', edits: { 'aeb.warn_lead_s': 2.2 }, components: {}, retryOf: null });
      if (!both.ok) throw new Error(both.error);
      f.jira.byKey(both.issueKey).fields.fixVersions = [JANUARY];
      // Alone it needs no run. In the car with U-102 it costs all of them, which is what the release needs.
      expect(await f.check('2026-12-24')).toEqual([]);
      expect(await f.check('2027-01-05')).toEqual(['U-102']);
      expect(f.comments('KAN-2').at(-1)).toContain('20 new runs are still missing. The last day to start driving was 2027-01-04.');
    });

    it('says nothing without a date, without runs to drive, or without the pace of the team', async () => {
      const f = await planned('KAN-1');
      f.jira.byKey('KAN-2').fields.fixVersions = [{ id: '503', name: 'Later' }];
      expect(await f.check('2027-01-14')).toEqual([]);
      const made = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-19', null);
      if (!made.ok) throw new Error('setup');
      const { catalog } = (await f.store.getApproval(made.approvalId))!;
      const van = await createUpdate(f.deps, PLAN, catalog, { title: 'Van', edits: { 'aeb.crossing_ttc_s': 1.1 }, components: {}, retryOf: null });
      if (!van.ok) throw new Error(van.error);
      f.jira.byKey(van.issueKey).fields.fixVersions = [JANUARY];
      expect(await f.check('2027-01-15')).toEqual([]);
    });

    it('still checks the assumptions when Jira does not give the releases', async () => {
      const f = await withExpiring();
      f.jira.releasesOf = () => Promise.reject(new Error('Jira 503'));
      await dailyCheck(f.deps);
      f.advance(10 * DAY);
      expect(await dailyCheck(f.deps)).toEqual({ checked: 2, commented: ['U-102'], failed: [] });
    });
  });

  it('stays quiet about changes people made themselves', async () => {
    const f = await loaded();
    await dailyCheck(f.deps);
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect((await dailyCheck(f.deps)).commented).toEqual([]);
  });

  it('goes on when one work item cannot take a comment, and tries that one again', async () => {
    const f = await withExpiring();
    await dailyCheck(f.deps);
    f.advance(10 * DAY);
    f.jira.deleted.add(f.jira.byKey('KAN-2').id);
    expect(await dailyCheck(f.deps)).toEqual({ checked: 1, commented: [], failed: ['U-102'] });
    f.jira.deleted.clear();
    expect((await dailyCheck(f.deps)).commented).toEqual(['U-102']);
  });
});

describe('the history of an update', () => {
  it('tells what happened, newest first, in words', async () => {
    const f = await loaded();
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 1.15 } });
    await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 3, caseIds: ['stat-ro-60', 'mov-mm-30'] });
    await f.assess();
    await postAssessment(f.deps, 'U-102', 'U-102-A1');
    await withdrawAssumption(f.deps, SAMPLE_CATALOG, { assumptionId: 'EQ-2', reason: 'Replaced by CS-18.' });
    const lines = toHistory(await f.store.listHistory('U-102', 'sample-approval', 0, 50), SAMPLE_CATALOG);
    expect(lines.map((l) => l.text)).toEqual([
      'Withdrew assumption EQ-2: Replaced by CS-18.',
      'Posted assessment U-102-A1 to Jira.',
      'Saved assessment U-102-A1 for revision 3.',
      'Confirmed re-test tasks: 2 created.',
      'Saved revision 3: Brake threshold 1.15 s.',
      'Loaded with the sample.',
    ]);
    expect(lines[0]).toMatchObject({ actor: 'reviewer-1', at: '2026-12-01 09:00 UTC' });
  });
});

describe('posting an assessment to Jira', () => {
  it('copies the record, its open points and its digest into a comment', async () => {
    const f = await loaded();
    await f.assess();
    expect(await postAssessment(f.deps, 'U-102', 'U-102-A1')).toEqual({ ok: true, issueKey: 'KAN-2' });
    const [comment] = f.jira.byKey('KAN-2').comments;
    expect(comment).toContain('Evidence: 5 of 10 tests still count.');
    expect(comment).toContain('Open points: 5 tests still need 9 new runs.');
    expect(comment).toMatch(/SHA-256 [0-9a-f]{64}/);
  });

  it('refuses a record that was changed after it was saved', async () => {
    const f = await loaded();
    await f.assess();
    f.store.records.get('U-102-A1')!.answers.rationale = 'Something else entirely.';
    expect(await postAssessment(f.deps, 'U-102', 'U-102-A1')).toMatchObject({ ok: false, error: expect.stringContaining('was changed after it was saved') });
    expect(f.jira.byKey('KAN-2').comments).toHaveLength(0);
  });
});
