// What the panel on a work item says when Warrant does not track it: the answer for the change
// its text asks for, or the question that is open. Nothing is saved, and nobody has to press
// anything to see it.

import type { Catalog } from '../approvals/catalog';
import { writtenByWarrant } from '../jira/issues';
import { OPERATION_PROPERTY } from '../jira/port';
import type { AccessDeps } from './access';
import { readForBraking, readWithComments, type IssueWords } from './read-change';
import { releaseRisks, riskOfChange, type ReleaseRisk } from './release';
import { fitsOf } from './rule-step';
import { restsOnAssumptions } from './trial';
import { catalogsInUse, changeIn, tryChange } from './work-item';

export type RequestSummary =
  | {
      kind: 'request';
      answers: Array<{ approvalName: string; headline: string; rests: string | null; /** What is left in one car with another update, for each update it does not fit with. */ together: string[] }>;
      changes: string[];
      readFrom: string[];
      warnings: string[];
    }
  | { kind: 'question'; asks: Array<{ label: string; why: string; quote: string }> }
  /** The text asks for values the approved software has already. */
  | { kind: 'already'; says: string[] }
  /** Warrant wrote it for an update that is not stored any more. */
  | { kind: 'removed' }
  /** There is no approval to read the text against. */
  | { kind: 'no-approval' };

const besideText = (r: ReleaseRisk): string =>
  'conflict' in r
    ? `Not in one release with ${r.updateId}: ${r.conflict}`
    : `In one car with ${r.updateId}: ${r.kept === 0 ? 'no test' : `${r.kept} of ${r.total} tests`} still ${r.kept === 0 || r.kept === 1 ? 'counts' : 'count'}, ${r.runsNeeded} new ${r.runsNeeded === 1 ? 'run' : 'runs'}.`;

/** The other updates that a tracked one cannot ship with, in the same words. */
export async function besideUpdate(deps: AccessDeps, updateId: string): Promise<string[]> {
  const update = await deps.store.getUpdate(updateId);
  return update ? (await releaseRisks(deps, update)).map(besideText) : [];
}

/** A request for a value the approved software has is no change, and no text without a value either. */
function alreadySo(catalogs: Catalog[], words: IssueWords): RequestSummary | null {
  const says = [...new Set(catalogs.flatMap((c) => readWithComments(words, c, readForBraking).already ?? []))];
  return says.length > 0 ? { kind: 'already', says } : null;
}

export async function requestSummary(deps: AccessDeps, issueId: string): Promise<RequestSummary | null> {
  const [text, catalogs] = await Promise.all([deps.jira.readText(issueId), catalogsInUse(deps)]);
  if (!text) return null;
  if (catalogs.length === 0) return { kind: 'no-approval' };
  const words = { summary: text.summary, text: text.text, comments: [] as string[] };
  const named = (w: typeof words) => fitsOf(catalogs, w);
  // Most work items name nothing of an approval. They cost no further call.
  const first = named(words);
  if (first.clear.length === 0 && first.unclear.length === 0) return alreadySo(catalogs, words);

  const [comments, mark] = await Promise.all([deps.jira.commentsOf([issueId]), deps.jira.readProperty(issueId, OPERATION_PROPERTY)]);
  if (writtenByWarrant(text.summary, { [OPERATION_PROPERTY]: mark ?? undefined })) return { kind: 'removed' };
  const { clear, unclear } = named({ ...words, comments: comments.get(issueId) ?? [] });
  if (clear.length === 0) {
    const asks = unclear.flatMap((f) => f.read.unclear);
    return asks.length > 0 ? { kind: 'question', asks: [...new Map(asks.map((a) => [`${a.label} ${a.why}`, a])).values()] } : null;
  }
  const answers = await Promise.all(
    clear.map(async ({ catalog, read }) => {
      const [trial, risks] = await Promise.all([tryChange(deps, catalog, changeIn(read)), riskOfChange(deps, catalog, changeIn(read))]);
      return { trial, answer: { approvalName: catalog.approval.name, headline: trial.headline, rests: restsOnAssumptions(trial.kept, trial.assumed), together: risks.map(besideText) } };
    }),
  );
  return {
    kind: 'request',
    answers: answers.map((a) => a.answer),
    changes: [...new Set(answers.flatMap((a) => a.trial.changes))],
    readFrom: [...new Set(clear.flatMap((f) => f.read.changes.map((c) => c.quote)))],
    warnings: [...new Set(clear.flatMap((f) => f.read.warnings))],
  };
}
