// The answers behind the Rovo agent, the skill and the MCP tools. All but
// createRetestTasks are read-only, and that one needs a code from its own preview.
// The engine computes every state; the agent only phrases it. Each answer is
// checked against what the signed-in user can open in Jira, and names the
// revision it was computed for.

import { runsNeeded } from '../engine/effort';
import { evidenceMap } from '../engine/evidence-map';
import { caseLabel } from '../engine/regulation';
import type { CaseResult } from '../engine/types';
import type { CreateOnceDeps } from '../jira/create-once';
import { runPreflight } from '../jira/preflight';
import { digestOf } from '../records/digest';
import type { StoredUpdate } from '../store/types';
import { confirmTasks, TASKABLE, type TaskOutcome } from '../tasks/confirm';
import { visibleUpdates } from '../updates/access';
import { checkRelease, listed } from '../updates/release';
import { loadReview, type Review } from '../updates/review';
import { toCaseDetails } from '../view/case-detail';
import { editableParameters, parseEdits, type EditableParameter } from '../view/edits';
import { rangeText, withUnit } from '../view/format';
import { toTestPlan } from '../view/test-plan';
import { toUpdateView, type UpdateViewRow } from '../view/update-view';
import { toWaysView } from '../view/ways-view';
import { contextIssueKey, matchCases, matchParameter, numberFrom, updateNames, updateNumber, words, type ActionPayload } from './inputs';

export type AnswerDeps = CreateOnceDeps & { actor: string };

type Failure = { error: string };

// The same words for a hidden update and an unknown one, so the answer reveals nothing.
const NOT_OPEN: Failure = { error: 'There is no update with that name that you can open in Jira.' };

const supported = (c: CaseResult) => c.state === 'carried-forward' || c.state === 'carried-forward-under-assumption';

const openUpdates = async (deps: AnswerDeps): Promise<StoredUpdate[]> => visibleUpdates(deps, await deps.store.listUpdates());

interface Found {
  review: Review;
  /** Set when the question came from a re-test task: the case that task is for. */
  taskCaseId?: string;
}

async function findReview(deps: AnswerDeps, payload: ActionPayload): Promise<Found | Failure> {
  const open = await openUpdates(deps);
  const find = async (text: string): Promise<{ update: StoredUpdate; taskCaseId?: string } | undefined> => {
    const wanted = (updateNumber(text) ?? text).toLowerCase();
    if (!wanted) return undefined;
    const update = open.find((u) => u.id.toLowerCase() === wanted || u.issueKey.toLowerCase() === wanted);
    if (update) return { update };
    for (const u of open) {
      const task = (await deps.store.listTasks(u.id)).find((t) => t.issueKey.toLowerCase() === wanted);
      if (task) return { update: u, taskCaseId: task.caseId };
    }
    return undefined;
  };

  const named = words(payload.update);
  let found = await find(named || contextIssueKey(payload));
  if (!found && !named) {
    const [only, ...more] = open;
    if (only && more.length > 0) return { error: `Which update? You can open ${open.map((u) => u.id).join(' and ')}.` };
    if (only) found = { update: only };
  }
  if (!found) return NOT_OPEN;
  const review = await loadReview(deps.store, found.update.id);
  return review ? { review, ...(found.taskCaseId && { taskCaseId: found.taskCaseId }) } : NOT_OPEN;
}

const failed = <T extends object>(r: T | Failure): r is Failure => 'error' in r;

function header(review: Review) {
  const view = toUpdateView(review.result, review.input);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    summary: review.update.summary,
    approval: review.input.approval.name,
    revision: review.revision.revision,
    build: review.revision.buildId,
    changes: [...view.changes, ...view.componentChanges].map((c) => `${c.label} (${c.key}): ${c.from} to ${c.to}`),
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
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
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
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const matches = matchCases(words(payload.case) || (found.taskCaseId ?? ''), review.input.approval.cases);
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
  const { fromBuild } = review.input.revision;
  const options = editableParameters(review.catalog.parameters, fromBuild, { ...review.input.revision.toBuild, parameters: review.revision.parameters });
  const named = words(payload.parameter);
  const match = named ? options.find((p) => p.key === matchParameter(named, options)) : options[0];
  return match ?? { error: `${named} cannot be previewed. Use ${options.map((p) => p.label.toLowerCase()).join(', ')}.` };
}

const parameterName = (p: EditableParameter) => `${p.label} (${p.key})`;

export async function previewChange(deps: AnswerDeps, payload: ActionPayload) {
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const parameter = editable(review, payload);
  if (failed(parameter)) return parameter;
  const request = parseEdits({ [parameter.key]: numberFrom(payload.value) }, review.catalog.parameters);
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
    parameter: parameterName(parameter),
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
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const parameter = editable(review, payload);
  if (failed(parameter)) return parameter;
  const map = evidenceMap(review.input, parameter.key, parameter);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    revision: review.revision.revision,
    parameter: parameterName(parameter),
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
      ...(map.fewest.leavesOutHolds && { note: 'Values with a case on hold are left out.' }),
    },
    note: 'This counts test runs only. It does not say which value is safe or right for the vehicle.',
  };
}

/** The runs to drive for an update, in track order. */
export async function getTestPlan(deps: AnswerDeps, payload: ActionPayload) {
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const plan = toTestPlan(review.result, review.input);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    revision: review.revision.revision,
    build: review.revision.buildId,
    runsToDrive: plan.runs,
    blocks: plan.blocks.map((b) => ({
      block: b.title,
      setup: b.setup,
      runs: b.runs,
      cases: b.items.map((i) => ({
        case: i.caseLabel,
        runs: i.runs,
        subjectSpeed: i.subject,
        target: i.target,
        highestImpactSpeed: `${i.limitKph} km/h`,
        ...(i.onHold && { note: 'On hold: record first why its run failed.' }),
      })),
    })),
    note: 'The order changes the load and the target as rarely as possible. The sheet for the lab is on the Warrant page, under Re-test tasks.',
  };
}

/** What would save runs: one study over the changed value, or leaving one of several changes out. */
export async function compareWays(deps: AnswerDeps, payload: ActionPayload) {
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const needed = runsNeeded(review.result.cases);
  const ways = toWaysView(review.input, review.result);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    revision: review.revision.revision,
    newRunsNeeded: needed,
    studies: ways.studies.map((s) => ({
      value: s.label,
      range: s.range,
      casesItWouldHaveToCover: s.cases,
      runsSaved: s.runsSaved,
      runsLeft: needed - s.runsSaved,
    })),
    leavingOneChangeOut: ways.without.map((w) => ({ change: w.label, newRunsNeeded: w.runsNeeded })),
    note: 'A study saves runs only if its result lets a reviewer accept the assumption. These are counts of test work, not advice on what is right for the vehicle. Nothing was saved.',
  };
}

/** What several updates come to when one car gets them all. */
export async function checkReleaseAnswer(deps: AnswerDeps, payload: ActionPayload) {
  const open = await openUpdates(deps);
  const ids = updateNames(words(payload.updates)).map((name) => open.find((u) => u.issueKey.toLowerCase() === name.toLowerCase())?.id ?? name);
  if (new Set(ids).size < 2) {
    return { error: open.length > 1 ? `Name at least two updates. You can open ${listed(open.map((u) => u.id))}.` : 'There are not two updates that you can open in Jira.' };
  }
  const checked = await checkRelease(deps, ids);
  if (!checked.ok) return { error: checked.error };
  const { parts, conflicts, together, approvalName } = checked.release;
  return {
    approval: approvalName,
    alone: parts.map((p) => ({ update: p.updateId, issue: p.issueKey, summary: p.summary, supportedCases: p.kept, cases: p.total, newRunsNeeded: p.runsNeeded })),
    ...(conflicts.length > 0 && { contradictions: conflicts }),
    ...(together && {
      inOneRelease: {
        changes: together.changes,
        supportedCases: together.kept,
        cases: together.total,
        newRunsNeeded: together.runsNeeded,
        casesOnHold: together.onHold,
        casesThatLoseEvidenceOnlyTogether: together.lost.map((c) => ({ case: c.caseLabel, why: c.why })),
      },
    }),
    saved: false,
    note:
      conflicts.length > 0
        ? 'One car cannot have both values, so these updates cannot be decided as one release until one of them changes.'
        : 'Nothing was saved. To plan the runs of the release, assess it as one update on the Warrant page, under All updates.',
  };
}

const OUTCOME_WORDS: Record<TaskOutcome['outcome'], string> = {
  created: 'created as',
  retargeted: 'given the new target in',
  reopened: 'asked for again in',
  unchanged: 'already up to date in',
  'no-longer-needed': 'no longer needed, marked in',
  'pending-resolution': 'waiting for Jira to confirm',
  failed: 'failed',
};

/** The open cases a request names, where their tasks go, and the code that stands for exactly this list. */
async function retestPlan(deps: AnswerDeps, payload: ActionPayload) {
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const { update, revision } = review;
  if (!(await deps.jira.canEdit(update.issueId))) {
    return { error: `Only people who can edit ${update.issueKey} can create its re-test tasks.` };
  }

  const named = words(payload.cases);
  const wanted = named && !/^all\b/i.test(named) ? new Set(named.split(/[;\n]+/).flatMap((x) => matchCases(x, review.input.approval.cases).map((c) => c.id))) : null;
  if (wanted && wanted.size === 0) return { error: 'No modeled case fits those words. Ask which cases the user means.' };
  const rows = toUpdateView(review.result, review.input).rows.filter(
    (r) => TASKABLE.has(r.state) && (!wanted || wanted.has(r.caseId)),
  );
  if (rows.length === 0) return { error: `No case of ${update.id} revision ${revision.revision} needs a re-test.` };

  const issue = (await deps.jira.readIssues([update.issueId])).get(update.issueId);
  if (!issue) return NOT_OPEN;
  const preflight = await runPreflight(deps.jira, issue.projectId);
  if (!preflight.ready) return { error: preflight.reason };

  const caseIds = rows.map((r) => r.caseId);
  // It covers the revision and the cases, so a "yes" cannot be reused after either changed.
  const code = digestOf({ update: update.id, revision: revision.revision, build: revision.buildId, caseIds }).slice(0, 8);
  return { review, rows, caseIds, code, plan: preflight.plan };
}

/** Says which tasks would be created, and gives the code that creating them needs. Changes nothing. */
export async function planRetestTasks(deps: AnswerDeps, payload: ActionPayload) {
  const p = await retestPlan(deps, payload);
  if (failed(p)) return p;
  const { update, revision } = p.review;
  const tasks = new Set((await deps.store.listTasks(update.id)).map((t) => t.caseId));
  const fresh = p.rows.filter((r) => !tasks.has(r.caseId)).length;
  const reused = p.rows.length - fresh;
  const what = [
    fresh > 0 ? `create ${fresh} re-test ${fresh === 1 ? 'task' : 'tasks'}` : null,
    reused > 0 ? `update ${reused} existing ${reused === 1 ? 'task' : 'tasks'}` : null,
  ]
    .filter(Boolean)
    .join(' and ');
  return {
    update: update.id,
    revision: revision.revision,
    tasksToCreate: fresh,
    tasksToUpdate: reused,
    cases: p.rows.map((r) => ({ caseId: r.caseId, case: r.caseLabel, why: r.why })),
    confirmationCode: p.code,
    ask: `Ask the user to confirm: ${what} in Jira space ${p.plan.projectKey} for ${update.id} revision ${revision.revision}? Only if they say yes, call create-retest-tasks with the confirmation code.`,
  };
}

/** Creates the tasks of a plan. Needs that plan's code. */
export async function createRetestTasks(deps: AnswerDeps, payload: ActionPayload) {
  const given = words(payload.confirmationCode);
  if (!given) return { error: 'Call plan-retest-tasks first, show the user its list and ask. Creating tasks needs the confirmation code it returns.' };
  const p = await retestPlan(deps, payload);
  if (failed(p)) return p;
  if (given !== p.code) {
    return { error: 'That confirmation code does not fit the current revision and cases. Call plan-retest-tasks again, show the user the list and ask again.' };
  }

  const { update, revision, input } = p.review;
  const done = await confirmTasks(deps, p.plan, { updateId: update.id, revision: revision.revision, caseIds: p.caseIds });
  if (!done.ok) return { error: done.error };
  const label = new Map(input.approval.cases.map((c) => [c.id, caseLabel(c)]));
  return {
    update: update.id,
    revision: done.revision,
    results: done.outcomes.map((o) => {
      const tail = 'issueKey' in o ? ` ${o.issueKey}` : 'error' in o ? `: ${o.error}` : '';
      return `${label.get(o.caseId) ?? o.caseId}: ${OUTCOME_WORDS[o.outcome]}${tail}`;
    }),
  };
}
