// The answers behind the Rovo agent, the skill and the MCP tools. All but
// createRetestTasks, trackChange and commentAnswer are read-only, and those three need
// a code from their own preview.
// The engine computes every state; the agent only phrases it. Each answer is
// checked against what the signed-in user can open in Jira, and names the
// revision it was computed for.

import { paceOf, type KnownPace } from '../approvals/pace';
import { runsNeeded } from '../engine/effort';
import { evidenceMap } from '../engine/evidence-map';
import { trackDays } from '../engine/track';
import { caseLabel } from '../engine/regulation';
import { today, type Catalog } from '../approvals/catalog';
import { applyChange, type BuildChange } from '../engine/revision';
import type { Build, CaseResult } from '../engine/types';
import type { CreateOnceDeps } from '../jira/create-once';
import { runPreflight } from '../jira/preflight';
import { digestOf } from '../records/digest';
import type { StoredUpdate } from '../store/types';
import { confirmTasks, TASKABLE, type TaskOutcome } from '../tasks/confirm';
import { visibleUpdates } from '../updates/access';
import { changeOf } from '../updates/change-of';
import { fleetCheck, type FleetRow } from '../updates/fleet';
import { jiraWork, type PlannedApproval, type PlannedRelease } from '../updates/jira-work';
import { checkRelease, decideRelease, releaseRisks, riskOfChange, type ReleaseRisk } from '../updates/release';
import { loadReview, loadReviews, type Review } from '../updates/review';
import type { FoundChange } from '../updates/read-change';
import { answerComment, commentOnce } from '../updates/rule-step';
import { restsOnAssumptions } from '../updates/trial';
import { catalogsToRead, changeIn, openCatalogs, readAgainst, readWorkItem, trackWorkItem, tryChange } from '../updates/work-item';
import { toCaseDetails } from '../view/case-detail';
import { editableParameters, parseEdits, type EditableParameter } from '../view/edits';
import { listed, rangeText, withUnit } from '../view/format';
import { notDecided } from '../view/not-decided';
import { toTestPlan } from '../view/test-plan';
import { namedOnCard } from '../view/test-names';
import { toUpdateView, type UpdateView, type UpdateViewRow } from '../view/update-view';
import { toWaysView } from '../view/ways-view';
import { contextIssueKey, fittingParameters, matchCases, numberFrom, updateNames, updateNumber, words, type ActionPayload } from './inputs';

export type AnswerDeps = CreateOnceDeps & { actor: string };

type Failure = { error: string };

// The same words for a hidden update and an unknown one, so the answer reveals nothing.
const NOT_OPEN: Failure = {
  error: 'There is no update with that name that you can open in Jira. Look up the names, or assess a change that is not tracked yet.',
};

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
    const task = await deps.store.getTaskByIssue(wanted.toUpperCase());
    const owner = task && open.find((u) => u.id === task.updateId);
    return owner ? { update: owner, taskCaseId: task.caseId } : undefined;
  };

  const named = words(payload.update);
  const inView = contextIssueKey(payload);
  let found = await find(named || inView);
  // A question asked beside a work item is about that one, not about the only update there happens to be.
  if (!found && !named && inView && open.length > 0) {
    return { error: `${inView} is not tracked as an update. Call assess-change to answer for the change in it, or name an update. You can open ${someOf(open)}.` };
  }
  if (!found && !named) {
    const [only, ...more] = open;
    if (only && more.length > 0) return { error: `Which update? You can open ${someOf(open)}.` };
    if (only) found = { update: only };
  }
  if (!found) return NOT_OPEN;
  const review = await loadReview(deps.store, found.update.id);
  return review ? { review: { ...review, update: found.update }, ...(found.taskCaseId && { taskCaseId: found.taskCaseId }) } : NOT_OPEN;
}

/** The updates by name, or the newest ten and how many more there are. */
function someOf(updates: StoredUpdate[]): string {
  if (updates.length <= 10) return listed(updates.map((u) => u.id));
  const newest = [...updates].sort((a, b) => b.createdMs - a.createdMs).slice(0, 10);
  return `${newest.map((u) => u.id).join(', ')} and ${updates.length - 10} more`;
}

const failed = <T extends object>(r: T | Failure): r is Failure => 'error' in r;

function header(review: Review) {
  const view = toUpdateView(review.result, review.input);
  const kept = review.result.cases.filter(supported).length;
  const rests = restsOnAssumptions(kept, review.result.counts['carried-forward-under-assumption']);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    summary: review.update.summary,
    approval: review.input.approval.name,
    revision: review.revision.revision,
    build: review.revision.buildId,
    changes: [...view.changes, ...view.componentChanges].map((c) => `${c.label}: ${c.from} to ${c.to}`),
    finding: view.headline,
    supportedCases: kept,
    ...(rests && { restsOnAssumptions: rests }),
    openCases: review.result.cases.filter((c) => !supported(c)).length,
    newRunsNeeded: runsNeeded(review.result.cases),
  };
}

/** Enough for one answer, and few enough to read before the action times out. */
const MOST_LISTED = 20;

export async function listUpdates(deps: AnswerDeps) {
  const open = await openUpdates(deps);
  const newest = new Set([...open].sort((a, b) => b.createdMs - a.createdMs).slice(0, MOST_LISTED));
  const updates = (await loadReviews(deps.store, open.filter((u) => newest.has(u)))).map(header);
  const { requests } = await jiraWork(deps, null, today(deps.nowMs()));
  const waiting = requests.map((r) => ({
    workItem: r.issueKey,
    summary: r.summary,
    changes: r.names,
    ...(r.releases.length > 0 && { release: r.releases.join(', ') }),
    ...(r.answer ? { supportedCases: r.answer.kept, cases: r.answer.total, newRunsNeeded: r.answer.runsNeeded } : { note: 'The new value cannot be read with certainty.' }),
  }));
  return {
    updates,
    ...(waiting.length > 0 && { changeRequestsNobodyHasAssessed: waiting }),
    ...(updates.length === 0 && { note: 'No update is loaded, or you cannot open any of them. The sample is loaded on the Warrant page. A change can be answered already with assess-change.' }),
    ...(open.length > MOST_LISTED && {
      note: `These are the newest ${MOST_LISTED} of ${open.length} updates. Tell the user so. Any other one can be asked for by its id or its Jira key.`,
    }),
  };
}

/** The approval a user means by its id, a part of its name, or the kind of vehicle. Undefined when that fits none, or several. */
function approvalNamed(catalogs: readonly Catalog[], named: string): Catalog | undefined {
  const exact = catalogs.find(({ approval }) => approval.id.toLowerCase() === named || approval.name.toLowerCase() === named);
  if (exact) return exact;
  const kind = /\bvans?\b/.test(named) ? 'van' : /\b(?:trucks?|lorry|lorries|bus|buses)\b/.test(named) ? 'truck' : /\b(?:cars?|passenger)\b/.test(named) ? 'car' : null;
  const kindOf = ({ approval }: Catalog) => ({ M1: 'car', N1: 'van' })[approval.cases[0]?.category as 'M1'] ?? 'truck';
  const fitting = catalogs.filter((c) => (kind ? kindOf(c) === kind : c.approval.name.toLowerCase().includes(named)));
  return fitting.length === 1 ? fitting[0] : undefined;
}

/** Who vouches for what. An account id says nothing to a reader, so it is not passed on. */
const declarationText = (d: UpdateView['declarations'][number]) => `${d.item}: ${d.says}, by ${d.byAccount ? 'a reviewer named on the Warrant page' : d.by} on ${d.date}. ${d.basis}`;

const assumptionText = (row: UpdateViewRow) =>
  row.assumption ? `${row.assumption.id} (${row.assumption.parameter} ${row.assumption.range})` : undefined;

export async function getUpdateEvidence(deps: AnswerDeps, payload: ActionPayload) {
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const view = toUpdateView(review.result, review.input);
  const tasks = await deps.store.listTasks(review.update.id);
  const [fleet, risks] = await Promise.all([fleetCheck(deps, review.catalog, changeOf(review.catalog, review.revision)), releaseRisks(deps, review.update)]);
  const readable = tasks.length > 0 ? await deps.jira.readIssues(tasks.map((t) => t.issueId)) : new Map();
  return {
    ...header(review),
    cases: view.rows.map((row) => {
      const task = tasks.find((t) => t.caseId === row.caseId && t.state === 'open');
      const issue = task ? readable.get(task.issueId) : undefined;
      const assumption = assumptionText(row);
      return {
        case: row.caseLabel,
        state: row.stateLabel,
        why: row.why,
        ...(row.nextAction && { next: row.nextAction }),
        sources: row.cited.map((c) => c.ref),
        ...(assumption && { assumption }),
        ...(issue && { retestTask: `${issue.key} (${issue.status})` }),
      };
    }),
    ...(view.declarations.length > 0 && { declarations: view.declarations.map(declarationText) }),
    ...(view.openVersions.length > 0 && {
      newVersionsNobodyDescribed: view.openVersions.map((v) => `${v.label} ${v.from} to ${v.to}: no earlier run counts until an engineer states on the Warrant page that nothing else in braking changed.`),
    }),
    ...openPoints(review.catalog, review.input.revision.toBuild),
    ...releaseNotes(risks),
    ...otherVehicles(fleet),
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
      error: `No modeled test fits. Warrant models ${review.input.approval.cases.map(caseLabel).join('; ')}.`,
    };
  }
  if (matches.length > 1) {
    return { error: `More than one test fits: ${matches.map(caseLabel).join('; ')}. Ask the user which one, or explain each of them.` };
  }

  const row = toUpdateView(review.result, review.input).rows.find((r) => r.caseId === match.id)!;
  const detail = toCaseDetails(review.result, review.input)[match.id]!;
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    revision: review.revision.revision,
    build: review.revision.buildId,
    case: detail.caseLabel,
    paragraphs: `${detail.regulation} ${detail.paragraphs.join(', ')}`,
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
      differences: e.differences.map((d) => `${d.label}: ${d.evidence} in the run, ${d.target} in the new build`),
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
  if (!named && options[0]) return options[0];
  const fits = fittingParameters(named, review.catalog.parameters.filter((p) => options.some((o) => o.key === p.key)));
  if (fits.length > 1) return { error: `"${named}" can mean ${fits.map((p) => `"${p.label}"`).join(' or ')}. Ask the user which one.` };
  const match = options.find((p) => p.key === fits[0]?.key);
  return match ?? { error: `${named} cannot be previewed. Use ${options.map((p) => p.label.toLowerCase()).join(', ')}.` };
}

export async function previewChange(deps: AnswerDeps, payload: ActionPayload) {
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const parameter = editable(review, payload);
  if (failed(parameter)) return parameter;
  const request = parseEdits({ [parameter.key]: numberFrom(payload.value, parameter.unit) }, review.catalog.parameters);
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
        return { case: row.caseLabel, state: row.stateLabel, why: row.why };
      });
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    comparedWithRevision: review.revision.revision,
    parameter: parameter.label,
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
    parameter: parameter.label,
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
      ...(map.fewest.leavesOutHolds && { note: 'Values with a test on hold are left out.' }),
    },
    note: 'This counts test runs only. It does not say which value is safe or right for the vehicle.',
  };
}

/** Whose figure a number of days rests on. Warrant has none of its own. */
const paceBasis = (p: KnownPace) => `${p.example ? 'An example pace that comes with the sample' : "The team's own pace"}: ${p.runsPerDay} ${p.runsPerDay === 1 ? 'run' : 'runs'} a day`;

/** The runs to drive for an update, in track order. */
export async function getTestPlan(deps: AnswerDeps, payload: ActionPayload) {
  const found = await findReview(deps, payload);
  if (failed(found)) return found;
  const { review } = found;
  const plan = toTestPlan(review.result, review.input);
  const pace = await paceOf(deps.store, review.input.approval.id);
  return {
    update: review.update.id,
    issue: review.update.issueKey,
    revision: review.revision.revision,
    build: review.revision.buildId,
    runsToDrive: plan.runs,
    ...(pace && {
      daysOnTheTrack: {
        days: trackDays(plan.runs, pace.runsPerDay),
        insteadOf: trackDays(review.result.cases.length * 2, pace.runsPerDay),
        basis: `${paceBasis(pace)}.`,
      },
    }),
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

/** The planned releases a text names. "2026.12" names "Release 2026.12". */
function releasesNamed(text: string, releases: PlannedRelease[]): PlannedRelease[] {
  const plain = (s: string) => s.toLowerCase().replace(/\b(?:the|release|version|fix version)\b/g, ' ').replace(/[^a-z0-9.]+/g, ' ').trim();
  const wanted = plain(text);
  return wanted ? releases.filter((r) => plain(r.name) === wanted || r.name.toLowerCase() === text.toLowerCase()) : [];
}

const releaseSummary = (r: PlannedRelease) => ({
  release: r.name,
  planned: r.date ?? 'no date in Jira',
  updates: r.approvals.flatMap((a) => a.updateIds),
  ...(r.approvals.some((a) => a.conflicts.length > 0) && { contradictions: r.approvals.flatMap((a) => a.conflicts) }),
  ...(r.approvals.length === 1 && r.approvals[0]!.kept !== null && { supportedCases: r.approvals[0]!.kept, cases: r.approvals[0]!.total, newRunsNeeded: r.approvals[0]!.runsNeeded }),
  ...(r.approvals.length > 1 && { byApproval: r.approvals.map((a) => ({ approval: a.approvalName, supportedCases: a.kept, cases: a.total, newRunsNeeded: a.runsNeeded })) }),
  notAssessed: r.notAssessed.length,
});

/** How many tests count and what has to be driven, in one clause. */
const standing = (kept: number, total: number, runs: number): string =>
  kept === total ? `all ${total} tests count` : `${kept} of ${total} tests count and ${runs} new ${runs === 1 ? 'run is' : 'runs are'} needed`;

/**
 * The first thing to say when someone asks whether a release can ship. The tests are no yes, and
 * open tests are a clear not yet. A change nobody has assessed comes first when it costs tests:
 * the numbers without it would answer for a car nobody builds.
 */
function canItShip(
  tests: ReadonlyArray<{ kept: number | null; total: number | null; runsNeeded: number | null }>,
  { notAssessed = 0, withRequests }: { notAssessed?: number; withRequests?: PlannedApproval['withRequests'] } = {},
): string {
  const sum = (of: (t: (typeof tests)[number]) => number | null) => tests.reduce((n, t) => n + (of(t) ?? 0), 0);
  const [kept, total, runs] = [sum((t) => t.kept), sum((t) => t.total), sum((t) => t.runsNeeded)];
  const decided = tests.length > 0 && tests.every((t) => t.kept !== null);
  const rest = (n: number) => (n > 0 ? ` This leaves out ${n} ${n === 1 ? 'change' : 'changes'} in it that nobody has assessed.` : '');
  if (tests.length === 1 && withRequests && withRequests.kept !== null && (!decided || withRequests.kept !== kept || withRequests.runsNeeded !== runs)) {
    const { issueKeys } = withRequests;
    const all = standing(withRequests.kept, withRequests.total!, withRequests.runsNeeded!);
    const others = rest(notAssessed - issueKeys.length);
    const start = withRequests.kept < withRequests.total! || (decided && kept < total) ? 'Not yet' : 'Warrant does not decide that';
    return decided
      ? `${start}. With ${listed(issueKeys)}, which nobody has assessed, ${all}. Without ${issueKeys.length === 1 ? 'it' : 'them'}, ${standing(kept, total, runs)}. A person decides on the release.${others}`
      : `${start}. Nobody has assessed the changes in it. With ${listed(issueKeys)} in one car, ${all}. A person decides on the release.${others}`;
  }
  if (!decided) return `Warrant cannot say yet: the changes in it are not assessed, or contradict each other.${rest(notAssessed)}`;
  const open = total - kept;
  if (open === 0) return `Warrant does not decide that. All braking tests still count; a person has to decide on the release.${rest(notAssessed)}`;
  return `Not yet: ${open} of ${total} tests no longer ${open === 1 ? 'counts' : 'count'}, and ${runs} new ${runs === 1 ? 'run has' : 'runs have'} to be driven first. A person decides on the release.${rest(notAssessed)}`;
}

/** Whether a text names updates and nothing else, so that no release has to be looked for. */
const onlyUpdates = (text: string): boolean =>
  text !== '' && text.split(/[\s,;&+]+/).every((w) => /^(?:and|with|updates?|u-?\d+|\d{3,5}|[a-z][a-z0-9_]*-\d+|)$/i.test(w));

/** What several updates come to when one car gets them all, named one by one or by their Jira version. */
export async function checkReleaseAnswer(deps: AnswerDeps, payload: ActionPayload) {
  const open = await openUpdates(deps);
  const text = words(payload.updates);
  let ids = updateNames(text).map((name) => open.find((u) => u.issueKey.toLowerCase() === name.toLowerCase())?.id ?? name);
  let release: PlannedRelease | undefined;
  // A version can be called 2027.100 or R-2027-101, so its name is looked for before any number is read as an update.
  if (!onlyUpdates(text) || !ids.every((id) => open.some((u) => u.id === id))) {
    const { releases } = await jiraWork(deps, null, today(deps.nowMs()));
    const whole = releasesNamed(text, releases);
    const parts = whole.length > 0 ? whole : text.split(/\s+and\s+|[,;&+]/i).flatMap((part) => releasesNamed(part, releases));
    const names = [...new Set(parts.map((r) => r.name))];
    if (names.length > 1) return { error: `Ask about one release at a time: ${names.join(' or ')}.` };
    if (parts.length > 1) return { error: `More than one release has that name. Name its updates instead: ${parts.map((r) => listed(r.approvals.flatMap((a) => a.updateIds))).join('; or ')}.` };
    [release] = parts;
    if (!release && !text && releases.length > 0) {
      return { plannedReleases: releases.map(releaseSummary), saved: false, note: 'These are the releases planned in Jira. For the tests of one, call check-release with its name.' };
    }
    if (!release && !onlyUpdates(text) && new Set(ids).size < 2 && text && releases.length > 0) {
      return {
        error: `No release planned in Jira has that name. Planned are ${listed(releases.map((r) => r.name))}. To check updates instead, name at least two of them. You can open ${someOf(open)}.`,
      };
    }
    // Several approvals, or requests alone: there is no list of updates to decide one by one.
    if (release && (release.approvals.length !== 1 || release.approvals[0]!.updateIds.length === 0)) {
      const [only] = release.approvals;
      return { canItShip: canItShip(release.approvals, { notAssessed: release.notAssessed.length, withRequests: only?.withRequests }), ...releaseSummary(release), ...notAssessedIn(release), ...(release.approvals.length === 1 && only?.withRequests && withThose(only.withRequests)), saved: false };
    }
    if (release) ids = release.approvals[0]!.updateIds;
  }
  if (!release && new Set(ids).size < 2) {
    return { error: open.length > 1 ? `Name at least two updates. You can open ${someOf(open)}.` : 'There are not two updates that you can open in Jira.' };
  }
  const checked = release ? await decideRelease(deps, open.filter((u) => ids.includes(u.id))) : await checkRelease(deps, ids);
  if (!checked.ok) return { error: checked.error };
  const { parts, conflicts, together, approvalName } = checked.release;
  const joined = release?.approvals[0]?.withRequests;
  const track = release?.approvals[0]?.track;
  const pace = track && (await paceOf(deps.store, release!.approvals[0]!.approvalId));
  return {
    ...(together && { canItShip: canItShip([together], { notAssessed: release?.notAssessed.length, withRequests: joined }) }),
    ...(release && { release: release.name, planned: release.date ?? 'no date in Jira' }),
    approval: approvalName,
    alone: parts.map((p) => ({ update: p.updateId, revision: p.revision, issue: p.issueKey, summary: p.summary, supportedCases: p.kept, cases: p.total, newRunsNeeded: p.runsNeeded })),
    ...(conflicts.length > 0 && { contradictions: conflicts }),
    ...(together && {
      inOneRelease: {
        changes: together.changes,
        supportedCases: together.kept,
        cases: together.total,
        newRunsNeeded: together.runsNeeded,
        casesOnHold: together.onHold,
        // One update alone loses nothing by shipping together, and saying so only confuses.
        ...(parts.length > 1 && { casesThatLoseEvidenceOnlyTogether: together.lost.map((c) => ({ case: c.caseLabel, why: c.why })) }),
      },
    }),
    ...(track &&
      pace && {
        testTrack: {
          days: track.days,
          ...(track.startBy && { startBy: track.startBy }),
          ...(track.late && { tooLate: 'The last day to start driving has passed. The runs, the report and this release date do not fit together.' }),
          basis: `${paceBasis(pace)}${pace.daysAfter > 0 ? `, then ${pace.daysAfter} working ${pace.daysAfter === 1 ? 'day' : 'days'} before the release` : ''}.`,
        },
      }),
    ...(release && notAssessedIn(release)),
    ...(joined && withThose(joined)),
    saved: false,
    note:
      conflicts.length > 0
        ? 'One car cannot have both values, so these updates cannot be decided as one release until one of them changes.'
        : 'Nothing was saved. To plan the runs of the release, assess it as one update on the Warrant page, under All updates.',
  };
}

/** The same release with the requests nobody has assessed in the car as well. */
const withThose = ({ kept, total, runsNeeded: runs, conflicts, track }: NonNullable<PlannedApproval['withRequests']>) => ({
  withThoseChangesInTheSameCar:
    kept === null
      ? { contradictions: conflicts }
      : {
          supportedCases: kept,
          cases: total,
          newRunsNeeded: runs,
          ...(track && { daysOnTheTrack: track.days, ...(track.startBy && { startBy: track.startBy }), ...(track.late && { tooLate: true }) }),
        },
});

/** Change requests in the release that Warrant has not assessed. They are not part of the numbers. */
const notAssessedIn = (r: PlannedRelease) =>
  r.notAssessed.length > 0 ? { notAssessedInThisRelease: r.notAssessed.map((n) => `${n.issueKey} ${n.summary} (${n.names.join('; ')})`) } : {};

/** What the regulation also asks for, so that no answer sounds like the whole of it. */
function openPoints(catalog: Catalog, to: Build) {
  const questions = notDecided(catalog, catalog.baseline, to);
  return questions.length > 0 ? { notDecidedByWarrant: questions.map((q) => `${q.title}: ${q.why}`) } : {};
}

/** Updates that cost tests when they ship in one release with this change. */
function releaseNotes(risks: ReleaseRisk[]) {
  if (risks.length === 0) return {};
  return {
    doesNotFitIntoOneReleaseWith: risks.map((r) =>
      'conflict' in r ? `${r.updateId}: they contradict each other. ${r.conflict}.` : `${r.updateId}: together ${r.kept} of ${r.total} tests still count and ${r.runsNeeded} new runs are needed.`,
    ),
  };
}

function otherVehicles(fleet: FleetRow[]) {
  const rows = fleet.flatMap((r) =>
    r.answer
      ? [
          {
            approval: r.approvalName,
            vehicle: r.vehicle,
            changes: r.answer.changes,
            supportedCases: r.answer.kept,
            cases: r.answer.total,
            newRunsNeeded: r.answer.runsNeeded,
            assessedAs: r.assessedAs ?? 'not assessed yet',
            ...(r.missing.length > 0 && { notFoundThere: r.missing }),
          },
        ]
      : [],
  );
  return rows.length > 0 ? { sameChangeOnOtherVehicles: rows } : {};
}

const SAY_WHAT = 'Say what changes, such as "brake threshold 1.1 s", or open the work item that describes it.';

/** A change nobody has saved: the words of the user, or the text of the work item they have open. */
async function readRequest(deps: AnswerDeps, payload: ActionPayload) {
  const key = words(payload.workItem) || contextIssueKey(payload);
  const said = words(payload.change);
  if (!key && !said) return { error: SAY_WHAT };

  const named = words(payload.approval).toLowerCase();
  const catalogs = await (named ? openCatalogs(deps) : catalogsToRead(deps));
  const wanted = named ? approvalNamed(catalogs, named) : undefined;
  if (named && !wanted) return { error: `There is no approval ${words(payload.approval)} that you can open. You can open ${listed(catalogs.map((c) => c.approval.id))}.` };

  const item = key ? await readWorkItem(deps, key, wanted?.approval.id) : null;
  if (item && !item.ok) return { error: item.error };
  // Words alone can be asked while an update is open; only its own text is no new request.
  if (item?.tracked && !said) {
    const { tracked: t, issue } = item;
    if (t.kind === 'approval') return { error: `${issue.key} is approval ${t.approvalId}, not a change request. ${SAY_WHAT}` };
    return { error: `${issue.key} is ${t.kind === 'task' ? 'a re-test task of' : 'already assessed as'} ${t.updateId}. Call get-update-evidence for it.` };
  }

  const reading = said ? readAgainst(catalogs, said, wanted?.approval.id) : item!;
  const { changes, unclear, warnings } = reading.read;
  if (unclear.length > 0) {
    const problems = unclear.map((u) => `${u.label}: ${u.why}`).join(' ');
    return {
      error: `Warrant could not read a new value with certainty. ${problems} Ask the user for the new value and pass it as the change, such as "brake threshold 1.1 s".`,
    };
  }
  const catalog = catalogs.find((c) => c.approval.id === reading.approvalId)!;
  if (changes.length === 0 && reading.read.already) {
    return { error: `${reading.read.already.join(' ')} So nothing changes, and every test counts as before. Ask the user whether another value is meant.` };
  }
  if (changes.length === 0) {
    const names = [...catalog.parameters.filter((p) => p.tryable), ...catalog.components].map((d) => d.label.toLowerCase());
    return { error: `No software value or component of the approval is named there. It has: ${names.join(', ')}. Ask the user what changes.` };
  }
  const best = reading.fits.filter((f) => f.changes === reading.fits[0]!.changes && f.startElsewhere === reading.fits[0]!.startElsewhere);
  if (!wanted && best.length > 1) {
    return { error: `This change fits more than one approval: ${listed(best.map((f) => `${f.id} (${f.name})`))}. Ask the user which one, and pass its id.` };
  }

  const change = changeIn(reading.read);
  const issue = item && !item.tracked ? item : null;
  // It covers the work item, the approval and the change, so a "yes" to one answer cannot save another.
  const code = issue?.canEdit ? digestOf({ issue: issue.issue.id, approval: catalog.approval.id, change }).slice(0, 8) : null;
  const [trial, fleet, risks] = await Promise.all([tryChange(deps, catalog, change), fleetCheck(deps, catalog, change), riskOfChange(deps, catalog, change)]);
  return { issue, catalog, change, read: reading.read, quotes: changes.map(upToValue), warnings, trial, fleet, risks, code };
}

/** The sentence behind a value, up to that value. What follows it was written by someone else and is not the agent's to read. */
function upToValue({ quote, to, approved }: FoundChange): string {
  const numbers = [...quote.matchAll(/v?(\d+(?:[.,]\d+)*)(?:\s*(ms|milliseconds?|seconds?|secs?|s|km\/h|kph|kmh)\b)?/gi)];
  const means = (m: RegExpMatchArray) => {
    const plain = m[1]!.replace(',', '.');
    const values = [plain, String(Number(plain)), ...(/^m/i.test(m[2] ?? '') ? [String(Number(plain) / 1000)] : [])];
    return values.includes(String(to)) || values.includes(String(approved));
  };
  const last = numbers.filter(means).at(-1);
  if (!last) return quote;
  const end = last.index! + last[0].length;
  return /[A-Za-z]/.test(quote.slice(end)) ? `${quote.slice(0, end)} \u2026` : quote;
}

/** Answers for a change described in a work item or in words. Saves nothing. */
export async function assessChange(deps: AnswerDeps, payload: ActionPayload) {
  const r = await readRequest(deps, payload);
  if (failed(r)) return r;
  const { issue, catalog, trial, code } = r;
  const rests = restsOnAssumptions(trial.kept, trial.assumed);
  const key = issue?.issue.key ?? null;
  return {
    workItem: key,
    approval: catalog.approval.name,
    approvalId: catalog.approval.id,
    changes: trial.changes,
    readFrom: r.quotes,
    ...(r.warnings.length > 0 && { warnings: r.warnings }),
    finding: trial.headline,
    supportedCases: trial.kept,
    ...(rests && { restsOnAssumptions: rests }),
    cases: trial.total,
    newRunsNeeded: trial.runsNeeded,
    openCases: trial.open.map((c) => ({ case: c.caseLabel, state: c.stateLabel, why: c.why })),
    ...(trial.declarations.length > 0 && { declarations: trial.declarations.map(declarationText) }),
    ...openPoints(catalog, applyChange(catalog.baseline, r.change, 'not-saved', 0)),
    ...releaseNotes(r.risks),
    ...otherVehicles(r.fleet),
    ...(trial.activationRangeChanged && { alsoNote: 'The speed range of emergency braking changes. Warrant does not judge this; a reviewer has to.' }),
    saved: false,
    ...(code && { confirmationCode: code }),
    ask: code
      ? `Show the user what was read and the answer. Then ask whether to track ${key} in Warrant as a software update with exactly these changes. Only if they say yes, and if you have the tool, call track-change with the confirmation code and whatChanges "${trial.changes.join('; ')}". Or, if they would rather leave the answer for others, call comment-answer with the same code and whatItSays "${trial.headline}". Without these tools, say that Assess braking tests in the ••• menu of the work item tracks it. ${IF_NOT}`
      : key
        ? `Show the user what was read and the answer. They cannot edit ${key}, so they cannot have it tracked.`
        : 'Show the user what was read and the answer. To track a change, its work item has to be open or named.',
  };
}

/** Leaves the answer on its work item as a comment. Needs that answer's code. */
export async function commentAnswer(deps: AnswerDeps, payload: ActionPayload) {
  const given = words(payload.confirmationCode);
  if (!given) return { error: 'Call assess-change first, show the user its answer and ask. Writing the comment needs the confirmation code it returns.' };
  const r = await readRequest(deps, payload);
  if (failed(r)) return r;
  if (!r.issue || given !== r.code) {
    return { error: 'That confirmation code does not fit the work item and the change as they are now. Call assess-change again, show the user the answer and ask again.' };
  }
  if (plainly(words(payload.whatItSays)) !== plainly(r.trial.headline)) {
    return { error: `What it says must be exactly "${r.trial.headline}", so that the user sees on the review card what is written.` };
  }
  const { id, key } = r.issue.issue;
  const commented = await commentOnce(deps, id, answerComment([{ catalog: r.catalog, read: r.read, trial: r.trial }]));
  return { workItem: key, commented, ...(commented && { written: `The answer is now a comment on ${key}.` }), finding: r.trial.headline, next: commented ? `The answer is a comment on ${key}. Offer to track it in Warrant with track-change.` : `The last comment of Warrant on ${key} says the same, so nothing was written.` };
}

/** Compares what a review card shows with what will be done. */
const plainly = (s: string) => s.toLowerCase().replace(/[\s.]+$/, '').trim();

/** Tracks the work item of an answer as a software update. Needs that answer's code. */
export async function trackChange(deps: AnswerDeps, payload: ActionPayload) {
  const given = words(payload.confirmationCode);
  if (!given) return { error: 'Call assess-change first, show the user its answer and ask. Tracking needs the confirmation code it returns.' };
  const r = await readRequest(deps, payload);
  if (failed(r)) return r;
  if (!r.issue || given !== r.code) {
    return { error: 'That confirmation code does not fit the work item and the change as they are now. Call assess-change again, show the user the answer and ask again.' };
  }
  const what = r.trial.changes.join('; ');
  if (plainly(words(payload.whatChanges)) !== plainly(what)) {
    return { error: `What changes must be exactly "${what}", so that the user sees on the review card what is saved.` };
  }
  const { id, key } = r.issue.issue;
  const done = await trackWorkItem(deps, r.catalog, { issue: { id, key }, change: r.change });
  if (!done.ok) return { error: done.error };
  return {
    written: `${done.issueKey} is now tracked in Warrant as ${done.updateId}.`,
    update: done.updateId,
    issue: done.issueKey,
    revision: 1,
    changes: r.trial.changes,
    finding: r.trial.headline,
    newRunsNeeded: r.trial.runsNeeded,
    next: r.trial.open.length > 0 ? 'Offer to create the re-test tasks with plan-retest-tasks.' : 'No test needs a new run. No assessment is saved yet. A person saves it on the Warrant page, under Assessment.',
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

const OUTCOME_COUNTS: Record<TaskOutcome['outcome'], string> = {
  created: 'created',
  retargeted: 'given the new target',
  reopened: 'asked for again',
  unchanged: 'already up to date',
  'no-longer-needed': 'marked as no longer needed',
  'pending-resolution': 'waiting for Jira to confirm',
  failed: 'failed',
};

/** What happened to the tasks, counted, so that the agent does not have to put it into words itself. */
function countedOutcomes(outcomes: TaskOutcome[]): string {
  const counts = new Map<TaskOutcome['outcome'], number>();
  for (const o of outcomes) counts.set(o.outcome, (counts.get(o.outcome) ?? 0) + 1);
  return [...counts].map(([outcome, n]) => `${n} ${OUTCOME_COUNTS[outcome]}`).join(', ');
}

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
  if (wanted && wanted.size === 0) return { error: 'No modeled test fits those words. Ask which tests the user means.' };
  const rows = toUpdateView(review.result, review.input).rows.filter(
    (r) => TASKABLE.has(r.state) && (!wanted || wanted.has(r.caseId)),
  );
  if (rows.length === 0) return { error: `No test of ${update.id} revision ${revision.revision} needs a re-test.` };

  const issue = (await deps.jira.readIssues([update.issueId])).get(update.issueId);
  if (!issue) return NOT_OPEN;
  const preflight = await runPreflight(deps.jira, issue.projectId);
  if (!preflight.ready) return { error: preflight.reason };

  const caseIds = rows.map((r) => r.caseId);
  // It covers the revision and the cases, so a "yes" cannot be reused after either changed.
  const code = digestOf({ update: update.id, revision: revision.revision, build: revision.buildId, caseIds }).slice(0, 8);
  return { review, rows, caseIds, code, plan: preflight.plan };
}

/** Part of every question before writing. After a cancelled review card the agent once said that the tasks were created. */
const IF_NOT = 'If the user cancels the review or the tool returns no "written", say that nothing was written to Jira.';

/** What creating the tasks of a plan writes to Jira, in one line for the review card. */
async function plannedWork(deps: AnswerDeps, { review, rows, plan }: Exclude<Awaited<ReturnType<typeof retestPlan>>, Failure>) {
  const stored = await deps.store.listTasks(review.update.id);
  const alive = stored.length > 0 ? await deps.jira.existing(stored.map((t) => t.issueId)) : new Set<string>();
  // A task deleted in Jira is created again, and one that has the current target is left alone.
  const tasks = new Map(stored.filter((t) => alive.has(t.issueId)).map((t) => [t.caseId, t]));
  const { revision, buildId } = review.revision;
  const upToDate = (caseId: string) => {
    const task = tasks.get(caseId);
    return task?.state === 'open' && task.target.revision === revision && task.target.buildId === buildId;
  };
  const touched = rows.filter((r) => !upToDate(r.caseId));
  if (touched.length === 0) return { error: `Every test asked about has its re-test task already, up to date with ${review.update.id} revision ${revision}. There is nothing to write to Jira.` };
  const fresh = touched.filter((r) => !tasks.has(r.caseId)).length;
  const reused = touched.length - fresh;
  const what = [
    fresh > 0 ? `create ${fresh} re-test ${fresh === 1 ? 'task' : 'tasks'}` : null,
    reused > 0 ? `update ${reused} existing ${reused === 1 ? 'task' : 'tasks'}` : null,
  ]
    .filter(Boolean)
    .join(' and ');
  return { fresh, reused, whatHappens: `${what[0]!.toUpperCase()}${what.slice(1)} in space ${plan.projectKey}: ${namedOnCard(touched.map((r) => r.caseLabel))}` };
}

/** Says which tasks would be created, and gives the code that creating them needs. Changes nothing. */
export async function planRetestTasks(deps: AnswerDeps, payload: ActionPayload) {
  const p = await retestPlan(deps, payload);
  if (failed(p)) return p;
  const { update, revision } = p.review;
  const work = await plannedWork(deps, p);
  if (failed(work)) return work;
  const { fresh, reused, whatHappens } = work;
  return {
    update: update.id,
    revision: revision.revision,
    tasksToCreate: fresh,
    tasksToUpdate: reused,
    cases: p.rows.map((r) => ({ case: r.caseLabel, why: r.why })),
    whatHappens,
    confirmationCode: p.code,
    ask: `Show the user the tests and ask whether to do this for ${update.id} revision ${revision.revision}. Only if they say yes, call create-retest-tasks with the confirmation code and whatHappens copied word for word from above. ${IF_NOT}`,
  };
}

/** Creates the tasks of a plan. Needs that plan's code. */
export async function createRetestTasks(deps: AnswerDeps, payload: ActionPayload) {
  const given = words(payload.confirmationCode);
  if (!given) return { error: 'Call plan-retest-tasks first, show the user its list and ask. Creating tasks needs the confirmation code it returns.' };
  const p = await retestPlan(deps, payload);
  if (failed(p)) return p;
  if (given !== p.code) {
    return { error: 'That confirmation code does not fit the current revision and tests. Call plan-retest-tasks again, show the user the list and ask again.' };
  }
  const work = await plannedWork(deps, p);
  if (failed(work)) return work;
  const { whatHappens } = work;
  if (plainly(words(payload.whatHappens)) !== plainly(whatHappens)) {
    return { error: `What happens must be exactly "${whatHappens}", so that the user sees on the review card what is written to Jira.` };
  }

  const { update, revision, input } = p.review;
  const done = await confirmTasks(deps, p.plan, { updateId: update.id, revision: revision.revision, caseIds: p.caseIds });
  if (!done.ok) return { error: done.error };
  const label = new Map(input.approval.cases.map((c) => [c.id, caseLabel(c)]));
  return {
    written: `Re-test tasks for ${update.id} revision ${done.revision}: ${countedOutcomes(done.outcomes)}.`,
    update: update.id,
    revision: done.revision,
    results: done.outcomes.map((o) => {
      const tail = 'issueKey' in o ? ` ${o.issueKey}` : 'error' in o ? `: ${o.error}` : '';
      return `${label.get(o.caseId) ?? o.caseId}: ${OUTCOME_WORDS[o.outcome]}${tail}`;
    }),
  };
}
