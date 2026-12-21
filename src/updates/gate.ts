// The workflow rule: whether Jira may move an update or a re-test task on. An update
// is finished when every case keeps its evidence and the saved assessment is current.
// Work items Warrant did not create always pass.

import { issueSummary } from '../view/issue-summary';
import type { Store } from '../store/types';

export type GateAnswer = { allowed: true } | { allowed: false; why: string };

const cases = (n: number) => `${n} ${n === 1 ? 'test is' : 'tests are'}`;

/** The stricter rule also asks for the second signature and for an assessment without open points. */
export async function mayMoveOn(store: Store, issueId: string, strict = false): Promise<GateAnswer> {
  const s = await issueSummary(store, issueId);
  if (!s || s.kind === 'approval') return { allowed: true };
  if (s.kind === 'task') {
    return s.stillNeeded
      ? {
          allowed: false,
          why: `Warrant: ${s.caseLabel} is still open for ${s.updateId} (${s.stateLabel.toLowerCase()}). Add the result of the re-test in Warrant first.`,
        }
      : { allowed: true };
  }
  const open = s.total - s.supported;
  const problems = [
    open > 0
      ? `${cases(open)} still open and ${s.newRunsNeeded} new ${s.newRunsNeeded === 1 ? 'run is' : 'runs are'} needed`
      : null,
    s.assessmentStatus === 'current'
      ? null
      : s.assessmentStatus === null
        ? 'no UN R156 assessment is saved'
        : `the assessment is out of date. ${s.assessment}`,
    ...(strict && s.assessmentStatus === 'current'
      ? [
          // Open tests are named above already.
          ...s.openPoints.filter((p) => !/^\d+ tests? still needs? /.test(p)).map((p) => p.replace(/\.$/, '')),
          s.signed === null ? `${s.assessmentId} still needs the signature of a second person` : null,
        ]
      : []),
  ].filter((p): p is string => p !== null);
  return problems.length === 0 ? { allowed: true } : { allowed: false, why: `Warrant: ${s.updateId} cannot move on. ${capital(problems.join('; '))}${/[.]$/.test(problems.at(-1)!) ? '' : '.'}` };
}

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Forge function behind the `jira:workflowValidator` module. */
export async function workflowAnswer(store: Store, args: { issue?: { id?: string | number } } | undefined, strict = false) {
  const id = args?.issue?.id;
  if (id === undefined) return { result: true };
  const answer = await mayMoveOn(store, String(id), strict);
  return answer.allowed ? { result: true } : { result: false, errorMessage: answer.why };
}
