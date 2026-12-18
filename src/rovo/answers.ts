// The answers behind the Rovo agent, the skill and the MCP tools. All read-only.
// The engine computes every state; the agent only phrases it. Each answer is
// checked against what the signed-in user can open in Jira, and names the
// revision it was computed for.

import { runsNeeded } from '../engine/effort';
import { evidenceMap } from '../engine/evidence-map';
import { caseLabel } from '../engine/regulation';
import type { CaseResult } from '../engine/types';
import type { JiraPort } from '../jira/port';
import { SAMPLE_UPDATES } from '../sample/aeb-sample';
import type { Store, StoredUpdate } from '../store/types';
import { loadReview, type Review } from '../updates/review';
import { toCaseDetails } from '../view/case-detail';
import { editableParameters, parsePreviewRequest, type EditableParameter } from '../view/edits';
import { rangeText, withUnit } from '../view/format';
import { toUpdateView, type UpdateViewRow } from '../view/update-view';
import { contextIssueKey, matchCases, numberFrom, words, type ActionPayload } from './inputs';

export interface AnswerDeps {
  store: Store;
  jira: JiraPort;
}

type Failure = { error: string };

// The same words for a hidden update and an unknown one, so the answer reveals nothing.
const NOT_OPEN: Failure = { error: 'There is no update with that name that you can open in Jira.' };

const supported = (c: CaseResult) => c.state === 'carried-forward' || c.state === 'carried-forward-under-assumption';

async function openUpdates(deps: AnswerDeps): Promise<StoredUpdate[]> {
  const updates = await deps.store.listUpdates();
  if (updates.length === 0) return [];
  const visible = await deps.jira.readIssues(updates.map((u) => u.issueId));
  return updates.filter((u) => visible.has(u.issueId));
}

async function findReview(deps: AnswerDeps, payload: ActionPayload): Promise<Review | Failure> {
  const open = await openUpdates(deps);
  const named = words(payload.update);
  const find = (text: string) =>
    open.find((u) => u.id.toLowerCase() === text.toLowerCase() || u.issueKey.toLowerCase() === text.toLowerCase());

  let update: StoredUpdate | undefined;
  if (named) {
    update = find(named);
  } else {
    update = find(contextIssueKey(payload)) ?? (open.length === 1 ? open[0] : undefined);
    if (!update && open.length > 1) {
      return { error: `Which update? You can open ${open.map((u) => u.id).join(' and ')}.` };
    }
  }
  if (!update) return NOT_OPEN;
  return (await loadReview(deps.store, update.id)) ?? NOT_OPEN;
}

const failed = <T extends object>(r: T | Failure): r is Failure => 'error' in r;

function header(review: Review) {
  const view = toUpdateView(review.result, review.input);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    summary: SAMPLE_UPDATES.find((u) => u.id === review.update.id)?.summary ?? '',
    revision: review.revision.revision,
    build: review.revision.buildId,
    changes: [...view.changes, ...view.componentChanges].map((c) => `${c.key}: ${c.from} to ${c.to}`),
    finding: view.headline,
    supportedCases: review.result.cases.filter(supported).length,
    openCases: review.result.cases.filter((c) => !supported(c)).length,
    newRunsNeeded: runsNeeded(review.result.cases),
  };
}

export async function listUpdates(deps: AnswerDeps) {
  const updates = [];
  for (const u of await openUpdates(deps)) {
    const review = await loadReview(deps.store, u.id);
    if (review) updates.push(header(review));
  }
  return updates.length > 0 ? { updates } : { updates, note: 'No update is loaded, or you cannot open any of them.' };
}

const assumptionText = (row: UpdateViewRow) =>
  row.assumption ? `${row.assumption.id} (${row.assumption.parameter} ${row.assumption.range})` : undefined;

export async function getUpdateEvidence(deps: AnswerDeps, payload: ActionPayload) {
  const review = await findReview(deps, payload);
  if (failed(review)) return review;
  const view = toUpdateView(review.result, review.input);
  const tasks = await deps.store.listTasks(review.update.id);
  const readable = tasks.length > 0 ? await deps.jira.readIssues(tasks.map((t) => t.issueId)) : new Map();
  return {
    ...header(review),
    cases: view.rows.map((row) => {
      const task = tasks.find((t) => t.caseId === row.caseId && t.state === 'open');
      const issue = task ? readable.get(task.issueId) : undefined;
      const assumption = assumptionText(row);
      return {
        caseId: row.caseId,
        case: row.caseLabel,
        state: row.stateLabel,
        why: row.why,
        ...(row.nextAction && { next: row.nextAction }),
        sources: row.cited.map((c) => c.ref),
        ...(assumption && { assumption }),
        ...(issue && { retestTask: `${issue.key} (${issue.status})` }),
      };
    }),
  };
}

export async function explainCase(deps: AnswerDeps, payload: ActionPayload) {
  const review = await findReview(deps, payload);
  if (failed(review)) return review;
  const matches = matchCases(words(payload.case));
  const [match] = matches;
  if (!match) {
    return {
      error: `No modeled case fits. Warrant models ${review.input.approval.cases.map(caseLabel).join('; ')}.`,
    };
  }
  if (matches.length > 1) {
    return { error: `More than one case fits: ${matches.map((c) => `${c.id} (${caseLabel(c)})`).join('; ')}.` };
  }

  const row = toUpdateView(review.result, review.input).rows.find((r) => r.caseId === match.id)!;
  const detail = toCaseDetails(review.result, review.input)[match.id]!;
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    revision: review.revision.revision,
    build: review.revision.buildId,
    caseId: match.id,
    case: detail.caseLabel,
    paragraphs: `UN R152 ${detail.paragraphs.join(', ')}`,
    state: detail.stateLabel,
    why: row.why,
    ...(row.nextAction && { next: row.nextAction }),
    evidence: detail.evidence.map((e) => ({
      source: e.ref,
      build: e.buildId,
      date: e.date,
      passed: e.passed,
      role: e.role,
      note: e.note,
      differences: e.differences.map((d) => `${d.key}: ${d.evidence} in the run, ${d.target} in the new build`),
      failedChecks: e.checks.filter((c) => !c.passed).map((c) => (c.detail ? `${c.label}: ${c.detail}` : c.label)),
    })),
    ...(detail.assumption && {
      assumption: {
        id: detail.assumption.id,
        covers: `${detail.assumption.parameter} ${detail.assumption.range}`,
        basis: detail.assumption.basis,
        reviewer: detail.assumption.reviewer,
      },
    }),
    ...(detail.thirdAttempt && { thirdAttemptRule: detail.thirdAttempt.rule }),
    resolutions: detail.resolutions.map((r) => `${r.ref}: ${r.kindLabel}. ${r.note}`),
  };
}

function editable(review: Review, payload: ActionPayload): EditableParameter | Failure {
  const options = editableParameters(review.update.id);
  const [first] = options;
  if (!first) return { error: `${review.update.id} changes no numeric AEB value, so there is nothing to preview.` };
  const named = words(payload.parameter);
  const match = named ? options.find((p) => p.key === named) : first;
  return match ?? { error: `${named} cannot be previewed on ${review.update.id}. Use ${options.map((p) => p.key).join(' or ')}.` };
}

export async function previewChange(deps: AnswerDeps, payload: ActionPayload) {
  const review = await findReview(deps, payload);
  if (failed(review)) return review;
  const parameter = editable(review, payload);
  if (failed(parameter)) return parameter;
  const request = parsePreviewRequest({ updateId: review.update.id, edits: { [parameter.key]: numberFrom(payload.value) } });
  if (!request.ok) return { error: request.error };

  const draft = await loadReview(deps.store, review.update.id, request.edits);
  if (!draft) return NOT_OPEN;
  const before = new Map(review.result.cases.map((c) => [c.caseId, c]));
  const rows = toUpdateView(draft.result, draft.input).rows;
  const crossed = (from: boolean) =>
    draft.result.cases
      .filter((c) => supported(before.get(c.caseId)!) === from && supported(c) !== from)
      .map((c) => {
        const row = rows.find((r) => r.caseId === c.caseId)!;
        return { caseId: c.caseId, case: row.caseLabel, state: row.stateLabel, why: row.why };
      });
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    comparedWithRevision: review.revision.revision,
    parameter: parameter.key,
    savedValue: withUnit(review.revision.parameters[parameter.key], parameter.unit),
    previewValue: withUnit(request.edits[parameter.key], parameter.unit),
    supportedCases: {
      saved: review.result.cases.filter(supported).length,
      preview: draft.result.cases.filter(supported).length,
    },
    newRunsNeeded: { saved: runsNeeded(review.result.cases), preview: runsNeeded(draft.result.cases) },
    casesThatLoseEvidence: crossed(true),
    casesThatGainEvidence: crossed(false),
    saved: false,
    note: 'A preview. To keep the value, save it as a revision on the Warrant page.',
  };
}

export async function mapParameter(deps: AnswerDeps, payload: ActionPayload) {
  const review = await findReview(deps, payload);
  if (failed(review)) return review;
  const parameter = editable(review, payload);
  if (failed(parameter)) return parameter;
  const map = evidenceMap(review.input, parameter.key, parameter);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    revision: review.revision.revision,
    parameter: parameter.key,
    valueBeforeTheUpdate: withUnit(map.current, map.unit),
    proposedValue: withUnit(map.proposed, map.unit),
    ranges: map.segments.map((s) => ({
      values: rangeText(s, map.unit),
      supportedCases: s.supported,
      newRunsNeeded: s.runsNeeded,
      casesOnHold: s.onHold,
    })),
    fewestNewRuns: map.fewest && {
      newRunsNeeded: map.fewest.runsNeeded,
      values: map.fewest.ranges.map((r) => rangeText(r, map.unit)),
    },
    note: 'This counts test runs only. It does not say which value is safe or right for the vehicle.',
  };
}
