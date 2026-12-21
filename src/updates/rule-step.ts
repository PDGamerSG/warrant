// Warrant as a step in a Jira automation rule: when a work item is created or its text
// changes, read the change out of it and answer in a comment. No model reads anything here.
// It says nothing on work items that have nothing to do with braking, so a rule can run on all of
// them. Where a text is close to emergency braking but names no value, it asks a person to look:
// silence would read as "no test is affected".
//
// Everyone who can open the work item can read the comment. It therefore names tests and
// numbers only: no lab report, and no other update the reader may not be allowed to see.

import type { Catalog, CatalogParameter } from '../approvals/catalog';
import { applyChange } from '../engine/revision';
import { digestOf } from '../records/digest';
import { writtenByWarrant } from '../jira/issues';
import { JiraError, OPERATION_PROPERTY } from '../jira/port';
import { withUnit } from '../view/format';
import { issueSummary } from '../view/issue-summary';
import { notDecided } from '../view/not-decided';
import { namedTogether } from '../view/test-names';
import type { AccessDeps } from './access';
import { readForBraking, readWithComments, type IssueWords, type ReadChange } from './read-change';
import { restsOnAssumptions, type TrialView } from './trial';
import { catalogsInUse, changeIn, readWorkItem, tryChange } from './work-item';

export interface RuleStepAnswer {
  status: 'answered' | 'value-needed' | 'look-needed' | 'no-braking-change' | 'tracked';
  /** One sentence, for a later step of the rule. */
  headline: string;
  newRuns: number;
  commented: boolean;
}

/** Remembers which answer was written last, so an edit elsewhere in the text brings no second comment. */
const COMMENT_PROPERTY = 'warrant-comment';

export interface Fit {
  catalog: Catalog;
  read: ReadChange;
}

/** The answer for one or more approvals, as a comment that everyone on the work item may read. */
export const answerComment = (answers: ReadonlyArray<Fit & { trial: TrialView }>, without: Fit[] = []): string[] => [
  'Warrant: which braking tests still count after this change?',
  ...answers.flatMap((a) => answerLines(a, a.trial)),
  ...without.map((f) => `${f.catalog.approval.name}: no answer. ${whyUnclear(f)}`),
  'Nothing is saved yet. To track this change, choose Assess braking tests in the ••• menu of this work item. There Warrant also shows other vehicles and the updates it cannot ship with. This is not an approval.',
];

function answerLines({ catalog, read }: Fit, trial: TrialView): string[] {
  const rests = restsOnAssumptions(trial.kept, trial.assumed);
  const questions = notDecided(catalog, catalog.baseline, applyChange(catalog.baseline, changeIn(read), 'not-saved', 0));
  return [
    `${catalog.approval.name}: ${trial.headline}.${rests ? ` ${rests}` : ''}`,
    `Read from “${[...new Set(read.changes.map((c) => c.quote))].join('” and “')}”: ${trial.changes.join('; ')}.`,
    ...(trial.open.length > 0 ? [`Tests that no longer count: ${namedTogether(trial.open.map((c) => c.caseLabel))}.`] : []),
    ...read.warnings,
    ...(questions.length > 0 ? [`Not decided here: ${questions.map((q) => q.title.toLowerCase()).join('; ')}.`] : []),
  ];
}

/** Why a value could not be read, for one approval. */
const whyUnclear = ({ read }: Fit): string =>
  read.unclear.map(({ label, why }) => (why.startsWith('This fits ') ? `“${label.toLowerCase()}” fits ${why.slice('This fits '.length)}` : `${label}: ${why}`)).join(' ');

/** A change that would be read: the approved value and one a little lower. */
function exampleChange({ label, unit, tryable }: CatalogParameter, approved: number): string {
  const step = tryable?.step ?? 0.1;
  const next = Number((approved - step * (step < 0.1 ? 2 : 1)).toFixed(3));
  return `${label.toLowerCase()} from ${withUnit(approved, unit)} to ${withUnit(next, unit)}`;
}

/** What to write so that the value can be read, with the first unclear value as the example. */
function valueNeeded(fits: Fit[]): string[] {
  const named = (label: string, words: string) => [label, label.split(',')[0]!].some((l) => l.toLowerCase() === words.toLowerCase());
  const [example] = fits.flatMap(({ catalog, read }) =>
    catalog.parameters.flatMap((p) => {
      const approved = catalog.baseline.parameters[p.key];
      return p.tryable && typeof approved === 'number' && read.unclear.some((u) => named(p.label, u.label)) ? [exampleChange(p, approved)] : [];
    }),
  );
  return [
    'Warrant: this text names a braking value, but no new value that can be read with certainty.',
    ...fits.map((f) => `${f.catalog.approval.name}: ${whyUnclear(f)}`),
    ...(example ? [`Write the new value, such as “${example}”, and Warrant can say which braking tests still count.`] : []),
  ];
}

const BRAKING = /\b(AEBS?|emergency[- ]brak(?:ing|es?)|(?:autonomous|automatic) braking)\b/i;
const SENSOR = /\b((?:camera|radar|lidar)(?:\s+(?:software|firmware))?)\b/i;
const SOFTWARE = /\b(?:software|firmware|calibrat\w*|over[- ]the[- ]air)\b/i;

/** The words that bring a text close to emergency braking, or null. A sensor counts only together with its software. */
function closeToBraking(text: string): string | null {
  const word = BRAKING.exec(text)?.[1] ?? (SOFTWARE.test(text) ? SENSOR.exec(text)?.[1] : undefined);
  return word ? (/^aeb/i.test(word) ? word.toUpperCase() : word.toLowerCase()) : null;
}

const nextMinor = (version: string) => version.replace(/^(\D*\d+\.)(\d+)/, (_, major: string, minor: string) => `${major}${Number(minor) + 1}`);

/** Asks a person to look, with a value and a component of the approval as examples of what can be read. */
function lookNeeded(word: string, { parameters, components, baseline }: Catalog): string[] {
  const value = parameters.find((p) => p.tryable && typeof baseline.parameters[p.key] === 'number');
  const part = components.find((c) => c.influences === null || c.influences.length > 0);
  const examples = [
    value ? exampleChange(value, baseline.parameters[value.key] as number) : null,
    part ? `${part.label.toLowerCase()} from ${baseline.components[part.key]} to ${nextMinor(baseline.components[part.key]!)}` : null,
  ].flatMap((e) => (e ? [`“${e}”`] : []));
  return [
    `Warrant: this text speaks of ${word}, and braking tests can depend on that. It names no value or component of an approval, so Warrant cannot say which tests still count.`,
    `If braking software changes, write what changes, such as ${examples.join(' or ')}. If not, nothing is needed.`,
  ];
}

/** Writes the comment unless the last one said the same. */
export async function commentOnce(deps: AccessDeps, issueId: string, lines: string[]): Promise<boolean> {
  const digest = digestOf(lines).slice(0, 16);
  const last = await deps.jira.readProperty(issueId, COMMENT_PROPERTY);
  if ((last as { digest?: unknown } | null)?.digest === digest) return false;
  // Marked first: when one of the two calls fails, a missing comment is better than the same one twice.
  await deps.jira.setProperty(issueId, COMMENT_PROPERTY, { digest });
  try {
    await deps.jira.addComment(issueId, lines);
  } catch (error) {
    // Jira refused it for certain, so the next try may write it.
    if (error instanceof JiraError && !error.ambiguous) await deps.jira.setProperty(issueId, COMMENT_PROPERTY, last ?? {}).catch(() => undefined);
    throw error;
  }
  return true;
}

/** The approvals a text can be answered for, and those with an open question. */
export function fitsOf(catalogs: readonly Catalog[], words: IssueWords): { clear: Fit[]; unclear: Fit[] } {
  const fits = catalogs.map((catalog): Fit => ({ catalog, read: readWithComments(words, catalog, readForBraking) }));
  const readable = fits.filter((f) => f.read.changes.length > 0 && f.read.unclear.length === 0);
  // A text that says where the value starts is about the vehicles that have that value.
  const meant = readable.filter((f) => f.read.startElsewhere === 0);
  return { clear: meant.length > 0 ? meant : readable, unclear: fits.filter((f) => f.read.unclear.length > 0) };
}

export async function ruleStep(deps: AccessDeps, issueIdOrKey: string): Promise<RuleStepAnswer> {
  const item = await readWorkItem(deps, issueIdOrKey);
  if (!item.ok) throw new Error(`${item.error} The step runs as the user of its connection.`);
  if (item.tracked) return trackedAnswer(deps, item.issue.id);
  // The rule also runs on the work items Warrant creates, and may be quicker than the saving of what is behind them.
  const mark = await deps.jira.readProperty(item.issue.id, OPERATION_PROPERTY);
  if (writtenByWarrant(item.issue.summary, { [OPERATION_PROPERTY]: mark ?? undefined })) {
    return { status: 'tracked', headline: 'Warrant created this work item.', newRuns: 0, commented: false };
  }

  const [text, comments] = await Promise.all([deps.jira.readText(item.issue.id), deps.jira.commentsOf([item.issue.id])]);
  const words = { summary: text?.summary ?? '', text: text?.text ?? '', comments: comments.get(item.issue.id) ?? [] };
  const catalogs = await catalogsInUse(deps);
  const { clear, unclear } = fitsOf(catalogs, words);
  if (clear.length > 0) {
    const trials = await Promise.all(clear.map((f) => tryChange(deps, f.catalog, changeIn(f.read))));
    const newRuns = trials.reduce((n, t) => n + t.runsNeeded, 0);
    const lines = answerComment(clear.map((f, i) => ({ ...f, trial: trials[i]! })), unclear);
    return {
      status: 'answered',
      headline: trials.length === 1 ? trials[0]!.headline : `${newRuns} new ${newRuns === 1 ? 'run' : 'runs'} over ${trials.length} approvals`,
      newRuns,
      commented: await commentOnce(deps, item.issue.id, lines),
    };
  }

  if (unclear.length > 0) {
    const lines = valueNeeded(unclear);
    return { status: 'value-needed', headline: 'This work item names a braking value, but not its new value.', newRuns: 0, commented: await commentOnce(deps, item.issue.id, lines) };
  }
  const word = closeToBraking(`${words.summary}\n${words.text}`);
  if (word && catalogs[0]) {
    const headline = 'This work item can touch emergency braking, but names no value or component of an approval.';
    return { status: 'look-needed', headline, newRuns: 0, commented: await commentOnce(deps, item.issue.id, lookNeeded(word, catalogs[0])) };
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
