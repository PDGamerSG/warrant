// The sentence Jira shows when it does not let an update move on. The browser preview shows the
// same one, so this file reads nothing: it only decides and words.

import type { IssueSummary } from '../view/issue-summary';

export type GateAnswer = { allowed: true } | { allowed: false; why: string };

export type UpdateState = Pick<
  Extract<IssueSummary, { kind: 'update' }>,
  'updateId' | 'supported' | 'total' | 'newRunsNeeded' | 'assessment' | 'assessmentId' | 'assessmentStatus' | 'openPoints' | 'signed'
>;

/** The stricter rule also asks for the second signature and for an assessment without open points. */
export function answerFor(s: UpdateState, strict = false): GateAnswer {
  const open = s.total - s.supported;
  const problems = [
    open > 0
      ? `${open} ${open === 1 ? 'test is' : 'tests are'} still open and ${s.newRunsNeeded} new ${s.newRunsNeeded === 1 ? 'run is' : 'runs are'} needed`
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
