import { describe, expect, it } from 'vitest';
import { attachSheet, readResultFile, resultFiles } from '../../src/evidence/files';
import { parseRunRows } from '../../src/evidence/run-row';
import { MODELED_CASES } from '../../src/engine/regulation';
import { SAMPLE_BUILDS } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { confirmTasks } from '../../src/tasks/confirm';
import { PLAN, fakeDeps } from '../fakes/deps';

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['stat-ro-60'] });
  return { ...f, update: f.jira.byKey('KAN-2'), task: f.jira.byKey('KAN-3'), other: f.jira.byKey('KAN-1') };
}

describe('the lab sheet through Jira', () => {
  it('goes out as a file on the update, named after its revision', async () => {
    const f = await loaded();
    expect(await attachSheet(f.deps, 'U-102')).toEqual({ ok: true, issueKey: 'KAN-2', name: 'U-102-r2-lab-sheet.csv' });
    expect(f.update.files[0]!.text.split('\n')).toHaveLength(11);
    expect(await attachSheet(f.deps, 'U-101')).toEqual({ ok: false, error: 'No test of U-101 needs a new run.' });
  });

  it('comes back from the update or a re-test task, newest first, and nothing else is offered', async () => {
    const f = await loaded();
    await f.jira.attach(f.update.id, { name: 'U-102-r2-lab-sheet.csv', text: 'old' });
    await f.jira.attach(f.task.id, { name: 'filled.CSV', text: '\uFEFFcase,build' });
    await f.jira.attach(f.task.id, { name: 'photo.png', text: '…' });
    await f.jira.attach(f.other.id, { name: 'other-update.csv', text: 'secret' });
    const files = await resultFiles(f.deps, 'U-102');
    expect(files.map((x) => [x.issueKey, x.filename])).toEqual([['KAN-3', 'filled.CSV'], ['KAN-2', 'U-102-r2-lab-sheet.csv']]);
    expect(await readResultFile(f.deps, 'U-102', files[0]!.id)).toEqual({ ok: true, text: 'case,build' });
  });

  it('refuses a file of another update, whatever id the page sends', async () => {
    const f = await loaded();
    await f.jira.attach(f.other.id, { name: 'other-update.csv', text: 'secret' });
    expect(await readResultFile(f.deps, 'U-102', f.other.files[0]!.id)).toEqual({
      ok: false,
      error: 'That file is not on U-102 or its re-test tasks any more.',
    });
  });

  it('refuses a file far larger than a result sheet', async () => {
    const f = await loaded();
    await f.jira.attach(f.update.id, { name: 'log.txt', text: 'x'.repeat(200_001) });
    expect(await readResultFile(f.deps, 'U-102', f.update.files[0]!.id)).toEqual({ ok: false, error: 'log.txt is too large for a result sheet.' });
  });
});

describe('sheets from other spreadsheet settings', () => {
  const header = 'case;build;variant;test_plan;subject_kph;target_kph;load;lateral_offset_m;approach_s;ttc_start_s;surface;slope_pct;ambient_c;light_lux;fuel_pct;impact_kph;warning_timing;warning_modes;braking_demand;activation;date;source';
  const row = 'stat-mm-40;sample-b0;"Sample hatchback, 1.5 L, LHD";TP-AEB-03;39,4;;max-mass;0,05;3,1;4,5;dry;0,3;16;23000;80;12,5;pass;pass;pass;pass;2026-12-01;LAB-1';
  const read = (text: string) => parseRunRows(text, { cases: MODELED_CASES, builds: SAMPLE_BUILDS, today: '2026-12-19' });

  it.each([
    ['semicolons', `${header}\n${row}`],
    ['tabs', `${header}\n${row}`.replace(/;/g, '\t')],
  ])('reads %s with decimal commas', (_name, text) => {
    const parsed = read(text);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    expect(parsed.runs[0]).toMatchObject({
      vehicleVariant: 'Sample hatchback, 1.5 L, LHD',
      impactSpeed: 12.5,
      setup: { subjectSpeed: 39.4, lateralOffsetM: 0.05, targetSpeed: null },
    });
  });

  it('never reads a decimal comma in a file where commas separate the cells', () => {
    const parsed = read(`${header}\n${row}`.replace(/,/g, '.').replace(/;/g, ',').replace('39.4', '"39,4"'));
    expect(!parsed.ok && parsed.errors).toContain('subject_kph: expected a number from 0 to 200, got "39,4".');
  });
});
