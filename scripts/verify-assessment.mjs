// Checks an assessment file that Warrant attached to a Jira work item. Uses nothing
// but Node.js, so an authority can read and run it on its own.
//   node scripts/verify-assessment.mjs U-102-A1.json <SHA-256 from the Jira comment>
// Without the second argument it only checks the file against itself. Whoever changes a
// file can change the digest inside it too, so that alone proves nothing.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [path, expected] = process.argv.slice(2);
if (!path) {
  console.error('Usage: node scripts/verify-assessment.mjs <file.json> <SHA-256 from the Jira comment>');
  process.exit(2);
}

/** JSON with sorted keys and no spaces. */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

const file = JSON.parse(readFileSync(path, 'utf8'));
if (file.format !== 'warrant-assessment-1') {
  console.error('This is not a Warrant assessment file.');
  process.exit(2);
}
const actual = createHash('sha256').update(canonical(file.record)).digest('hex');
const { record } = file;
const kept = record.snapshot.cases.filter((c) => c.state.startsWith('carried-forward')).length;
console.log(`${record.id}, revision ${record.revision}, saved ${record.savedAt}`);
console.log(`${kept} of ${record.snapshot.cases.length} cases keep their evidence`);
console.log(`SHA-256 ${actual}`);
if (file.renewedDigest) {
  console.log(`Renewed on ${file.renewedDigest.on}, because the id of a closed account was erased. Before that: ${file.renewedDigest.from}`);
}

const problems = [
  ...(actual === file.digest ? [] : ['The record does not match the digest in the file: it was changed.']),
  ...(!expected || expected === actual
    ? []
    : [
        expected === file.renewedDigest?.from
          ? 'The digest you gave is the one from before an account id was erased. Ask the manufacturer to post the new one.'
          : 'The record does not match the digest you gave.',
      ]),
];
if (problems.length > 0) console.log(problems.join('\n'));
else if (expected) console.log('Unchanged since it was saved.');
else console.log('The file agrees with the digest inside it. Compare the SHA-256 above with the one in the Jira comment to know that it is unchanged.');
process.exitCode = problems.length === 0 ? 0 : 1;
