// The way to the lab and back through Jira: the sheet goes out as an attachment of the
// update's work item, and the filled one is read from there, or from a re-test task.
// A file only fills the text box; adding the results stays the reviewer's step.

import type { AttachmentInfo, JiraPort } from '../jira/port';
import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import { toTestPlan } from '../view/test-plan';

export interface FileDeps {
  store: Store;
  jira: JiraPort;
}

export type ResultFile = Pick<AttachmentInfo, 'id' | 'issueKey' | 'filename' | 'created'>;

const RESULT_FILE = /\.(csv|tsv|txt)$/i;
/** Far more than 100 rows need. */
const MAX_BYTES = 200_000;

async function filesOf(deps: FileDeps, updateId: string): Promise<AttachmentInfo[]> {
  const update = await deps.store.getUpdate(updateId);
  if (!update) return [];
  const issues = [update.issueId, ...(await deps.store.listTasks(updateId)).map((t) => t.issueId)];
  return (await deps.jira.listAttachments(issues)).filter((a) => RESULT_FILE.test(a.filename));
}

/** Text files on the update and its re-test tasks, newest first. */
export async function resultFiles(deps: FileDeps, updateId: string): Promise<ResultFile[]> {
  return (await filesOf(deps, updateId))
    .sort((a, b) => b.created.localeCompare(a.created))
    .slice(0, 20)
    .map(({ id, issueKey, filename, created }) => ({ id, issueKey, filename, created }));
}

export type FileText = { ok: true; text: string } | { ok: false; error: string };

export async function readResultFile(deps: FileDeps, updateId: string, attachmentId: string): Promise<FileText> {
  // Only files that belong to this update, whatever id the page sends.
  const file = (await filesOf(deps, updateId)).find((a) => a.id === attachmentId);
  if (!file) return { ok: false, error: `That file is not on ${updateId} or its re-test tasks any more.` };
  if (file.bytes > MAX_BYTES) return { ok: false, error: `${file.filename} is too large for a result sheet.` };
  return { ok: true, text: (await deps.jira.readAttachment(file.id)).replace(/^\uFEFF/, '') };
}

/** The sheet for the lab: one row for each run to drive. */
export async function sheetFile(
  { store }: Pick<FileDeps, 'store'>,
  updateId: string,
): Promise<{ ok: true; file: { name: string; text: string }; issue: { id: string; key: string } } | { ok: false; error: string }> {
  const review = await loadReview(store, updateId);
  if (!review) return { ok: false, error: `${updateId} is not loaded.` };
  const { sheet } = toTestPlan(review.result, review.input);
  if (!sheet) return { ok: false, error: `No test of ${updateId} needs a new run.` };
  const { issueId: id, issueKey: key } = review.update;
  return { ok: true, file: { name: `${updateId}-r${review.revision.revision}-lab-sheet.csv`, text: `${sheet}\n` }, issue: { id, key } };
}

/** Attaches the sheet for the lab to the update's work item. */
export async function attachSheet(deps: FileDeps, updateId: string): Promise<{ ok: true; issueKey: string; name: string } | { ok: false; error: string }> {
  const made = await sheetFile(deps, updateId);
  if (!made.ok) return made;
  await deps.jira.attach(made.issue.id, made.file);
  return { ok: true, issueKey: made.issue.key, name: made.file.name };
}
