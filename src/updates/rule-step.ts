// Warrant as a step in a Jira automation rule: when a work item is created or its text
// changes, read the change out of it and answer in a comment. No model reads anything here.
// It says nothing on work items that name no braking value, so a rule can run on all of them.
//
// Everyone who can open the work item can read the comment. It therefore names tests and
// numbers only: no lab report, and no other update the reader may not be allowed to see.

import type { Catalog } from '../approvals/catalog';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import { applyChange, type BuildChange } from '../engine/revision';
import { digestOf } from '../records/digest';
import { withUnit } from '../view/format';
import { issueSummary } from '../view/issue-summary';
import { notDecided } from '../view/not-decided';
import type { AccessDeps } from './access';
import { readChange, type ReadChange } from './read-change';
import type { TrialView } from './trial';
import { openCatalogs, readWorkItem, tryChange } from './work-item';

export interface RuleStepAnswer {
  status: 'answered' | 'value-needed' | 'no-braking-change' | 'tracked';
  /** One sentence, for a later step of the rule. */
  headline: string;
  newRuns: number;
  commented: boolean;
}

/** Remembers which answer was written last, so an edit elsewhere in the text brings no second comment. */
const COMMENT_PROPERTY = 'warrant-comment';
const MOST_LISTED = 12;

interface Fit {
  catalog: Catalog;
  read: ReadChange;
}

/** Approvals the text is about. The bundled sample counts only once someone has loaded it, and after the own ones. */
async function fitting(deps: AccessDeps, text: string): Promise<Fit[]> {
  const sampleLoaded = (await deps.store.listUpdates()).some((u) => u.approvalId === SAMPLE_APPROVAL_ID);
  const isSample = (c: Catalog) => c.approval.id === SAMPLE_APPROVAL_ID;
  const catalogs = (await openCatalogs(deps)).filter((c) => !isSample(c) || sampleLoaded).sort((a, b) => Number(isSample(a)) - Number(isSample(b)));
  return catalogs.map((catalog) => ({ catalog, read: readChange(text, catalog) }));
}

const changeIn = ({ changes }: ReadChange): BuildChange => {
  const pick = (kind: 'parameter' | 'component') => changes.filter((c) => c.kind === kind).map((c) => [c.key, c.to] as const);
  return { parameters: Object.fromEntries(pick('parameter')), components: Object.fromEntries(pick('component')) as Record<string, string> };
};

function answerLines({ catalog, read }: Fit, trial: TrialView): string[] {
  const listed = trial.open.slice(0, MOST_LISTED).map((c) => c.caseLabel);
  const more = trial.open.length - listed.length;
  const questions = notDecided(catalog, catalog.baseline, applyChange(catalog.baseline, changeIn(read), 'not-saved', 0));
  return [
    `${catalog.approval.name}: ${trial.headline}.`,
    `Read from “${[...new Set(read.changes.map((c) => c.quote))].join('” and “')}”: ${trial.changes.join('; ')}.`,
    ...(listed.length > 0 ? [`Tests that no longer count: ${listed.join('; ')}${more > 0 ? `; and ${more} more` : ''}.`] : []),
    ...read.warnings,
    ...(questions.length > 0 ? [`Not decided here: ${questions.map((q) => q.title.toLowerCase()).join('; ')}.`] : []),
  ];
}

/** What to write so that the value can be read, with the first unclear value as the example. */
function valueNeeded({ catalog, read }: Fit): string[] {
  const parameter = catalog.parameters.find((p) => read.unclear.some((u) => u.label === p.label) && p.tryable);
  const approved = parameter && catalog.baseline.parameters[parameter.key];
  const next = parameter && typeof approved === 'number' ? Number((approved - parameter.tryable!.step * (parameter.tryable!.step < 0.1 ? 2 : 1)).toFixed(3)) : null;
  return [
    `Warrant: this text names ${[...new Set(read.unclear.map((u) => u.label))].join(' and ')}, but no new value that can be read with certainty.`,
    ...read.unclear.map((u) => `${u.label}: ${u.why}`),
    ...(next !== null ? [`Write the new value, such as “${parameter!.label.toLowerCase()} from ${withUnit(approved!, parameter!.unit)} to ${withUnit(next, parameter!.unit)}”, and Warrant can say which braking tests still count.`] : []),
  ];
}

/** Writes the comment unless the last one said the same. */
async function comment(deps: AccessDeps, issueId: string, lines: string[]): Promise<boolean> {
  const digest = digestOf(lines).slice(0, 16);
  const last = await deps.jira.readProperty(issueId, COMMENT_PROPERTY);
  if ((last as { digest?: unknown } | null)?.digest === digest) return false;
  await deps.jira.addComment(issueId, lines);
  await deps.jira.setProperty(issueId, COMMENT_PROPERTY, { digest });
  return true;
}

export async function ruleStep(deps: AccessDeps, issueIdOrKey: string): Promise<RuleStepAnswer> {
  const item = await readWorkItem(deps, issueIdOrKey);
  if (!item.ok) throw new Error(`${item.error} The step runs as the user of its connection.`);
  if (item.tracked) return trackedAnswer(deps, item.issue.id);

  const text = await deps.jira.readText(item.issue.id);
  const fits = await fitting(deps, `${text?.summary ?? ''}\n${text?.text ?? ''}`);
  const clear = fits.filter((f) => f.read.changes.length > 0 && f.read.unclear.length === 0);
  if (clear.length > 0) {
    const trials = await Promise.all(clear.map((f) => tryChange(deps, f.catalog, changeIn(f.read))));
    const newRuns = trials.reduce((n, t) => n + t.runsNeeded, 0);
    const lines = [
      'Warrant: which UN R152 braking tests still count after this change?',
      ...clear.flatMap((f, i) => answerLines(f, trials[i]!)),
      'Nothing is saved yet. To track this change, choose Assess braking tests in the ••• menu of this work item. There Warrant also shows other vehicles and the updates it cannot ship with. This is not an approval.',
    ];
    return {
      status: 'answered',
      headline: trials.length === 1 ? trials[0]!.headline : `${newRuns} new ${newRuns === 1 ? 'run' : 'runs'} over ${trials.length} approvals`,
      newRuns,
      commented: await comment(deps, item.issue.id, lines),
    };
  }

  const unclear = fits.find((f) => f.read.unclear.length > 0);
  if (unclear) {
    const lines = valueNeeded(unclear);
    return { status: 'value-needed', headline: 'This work item names a braking value, but not its new value.', newRuns: 0, commented: await comment(deps, item.issue.id, lines) };
  }
  return { status: 'no-braking-change', headline: 'This work item names no braking value of an approval.', newRuns: 0, commented: false };
}

/** A work item Warrant knows has its answer in the panel, so the rule gets it without a comment. */
async function trackedAnswer({ store }: AccessDeps, issueId: string): Promise<RuleStepAnswer> {
  const s = await issueSummary(store, issueId);
  const known = { status: 'tracked', newRuns: 0, commented: false } as const;
  if (s?.kind === 'update') return { ...known, headline: s.headline, newRuns: s.newRunsNeeded };
  if (s?.kind === 'task') return { ...known, headline: `${s.caseLabel}: ${s.stateLabel.toLowerCase()}` };
  return { ...known, headline: 'This work item holds an approval.' };
}
