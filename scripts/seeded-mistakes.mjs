// Plants one mistake at a time in a copy of the engine and runs the differential
// test on it. Every mistake must be caught; a test that misses one proves little.
//   npm run check:mistakes

import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const ENGINE = 'src/engine/evaluate.ts';
const source = readFileSync(join(root, ENGINE), 'utf8');

const MISTAKES = [
  ['one run closes a case', 'return first && second ? [first.id, second.id] : null;', 'return first ? [first.id] : null;'],
  ['a failed run does not hold the case', 'if (g.unresolved.length > 0) return', 'if (g.unresolved.length > 99) return'],
  ['any number of failures can be resolved away', 'const REPEAT_LIMIT = 2;', 'const REPEAT_LIMIT = 99;'],
  ['a failure inside an assumption is ignored', 'const clean = pairs.find((p) => !p.hold);', 'const clean = pairs[0];'],
  ['an assumption outlives a failure on the new values', 'const failedHere = exact.failures.length > 0;', 'const failedHere = false;'],
  ['older passes answer a failure of the car', 'unanswered.every((f) => later(e, f))', 'true'],
  ['an assumption may leave an input unstated', '[...parameters].every((k) => k in a.baseline && ', '[...parameters].every((k) => !(k in a.baseline) || '],
  ['an assumption covers cases it does not name', 'isActive(a, input.asOf) && a.caseIds.includes(c.id)', 'isActive(a, input.asOf)'],
  ['an expired assumption counts', 'if (a.expiresAt && a.expiresAt < asOf) return false;', ''],
  ['an assumption counts before it is approved', 'if (a.approvedAt > asOf) return false;', ''],
  ["the run's own value is not checked against the range", '    inRange(e.params[a.parameter], a) &&\n', ''],
  ['a component change passes under an assumption', '    e.diff.components.length === 0 &&\n    e.diff.parameters.length === 1 &&', '    e.diff.parameters.length === 1 &&'],
  ['an undeclared parameter counts as harmless', 'list == null || list.includes(AEB)', 'list != null && list.includes(AEB)'],
  ['a build from another branch counts', 'if (b.lineage !== approval.baselineLineage || ', 'if ('],
  ['evidence the viewer cannot open is ignored', 'if (entries.some((e) => access.viewerCannotRead.has(e.sourceRef))) {', 'if (false) {'],
  ['a run on a wet surface counts', "    s.surface === 'dry' &&\n", ''],
];

function caught([name, from, to]) {
  if (source.split(from).length !== 2) throw new Error(`"${name}" no longer matches ${ENGINE} exactly once.`);
  const dir = mkdtempSync(join(tmpdir(), 'warrant-mistake-'));
  for (const part of ['src', 'test', 'package.json', 'tsconfig.json']) cpSync(join(root, part), join(dir, part), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
  writeFileSync(join(dir, ENGINE), source.replace(from, to));
  const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
  return new Promise((done) => {
    execFile(process.execPath, [vitest, 'run', 'test/reference'], { cwd: dir }, (error, stdout) => {
      rmSync(dir, { recursive: true, force: true });
      // A crash is not a catch: the test itself must have run and failed.
      done(Boolean(error) && /1 failed/.test(stdout));
    });
  });
}

let missed = 0;
for (let i = 0; i < MISTAKES.length; i += 4) {
  const batch = MISTAKES.slice(i, i + 4);
  const results = await Promise.all(batch.map(caught));
  results.forEach((ok, j) => {
    if (!ok) missed += 1;
    console.log(`${ok ? 'caught' : 'MISSED'}  ${batch[j][0]}`);
  });
}
console.log(`${MISTAKES.length - missed} of ${MISTAKES.length} seeded mistakes caught`);
process.exitCode = missed === 0 ? 0 : 1;
