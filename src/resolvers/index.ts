import { NeedsAuthenticationError } from '@forge/api';
import Resolver from '@forge/resolver';
import { appDeps, schemaReady } from '../app/deps';
import { addAssumption, withdrawAssumption } from '../approvals/assumptions';
import { NO_STORED_EVIDENCE, latestToday, today, type Catalog } from '../approvals/catalog';
import { exampleApproval, exampleTruck } from '../approvals/example';
import { SAMPLE_PACE, paceOf, setPace } from '../approvals/pace';
import { approvedSoftware } from '../approvals/approved';
import { loadCatalog, originalCatalog } from '../approvals/load';
import { checkApproval, createApproval } from '../approvals/setup';
import { addStatement } from '../approvals/statements';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import { runsNeeded } from '../engine/effort';
import { evaluateUpdate, type EvaluateInput } from '../engine/evaluate';
import type { UpdateResult } from '../engine/types';
import { importRuns, updateOfBuild } from '../evidence/import';
import { attachSheet, readResultFile, resultFiles } from '../evidence/files';
import { recordResolution } from '../evidence/resolve';
import { exampleLabTable } from '../evidence/lab-table';
import { exampleFailedRow, exampleOldSoftwareRow, parseRunRows } from '../evidence/run-row';
import { ForgeJira } from '../jira/forge-jira';
import { runPreflight } from '../jira/preflight';
import { saveAssessment } from '../records/assessment';
import { attachAssessment, attachDossier, postAssessment } from '../records/post';
import { fileToSave, type FileKind } from '../records/download';
import { signAssessment } from '../records/sign';
import { toRecordViews } from '../records/record-view';
import { SAMPLE_CATALOG, SAMPLE_UPDATES, sampleInput } from '../sample/aeb-sample';
import { loadSample } from '../sample/loader';
import { loadSampleRequest, sampleRequest } from '../sample/request';
import { readSchemaStatus, requestSchemaSetup } from '../setup/schema';
import { confirmTasks, TASKABLE } from '../tasks/confirm';
import { assumptionImpact } from '../updates/assumption-impact';
import { approvalEditor, openUpdate, reviewerFor, visibleUpdates, type Reviewer } from '../updates/access';
import { createUpdate } from '../updates/create';
import { changeOf } from '../updates/change-of';
import { fleetCheck } from '../updates/fleet';
import { knownUpdates } from '../updates/known';
import { overview } from '../updates/overview';
import { jiraWork } from '../updates/jira-work';
import { assessRelease, checkRelease, releaseRisks, riskOfChange } from '../updates/release';
import { startOver } from '../updates/reset';
import { loadReview } from '../updates/review';
import { rebaseUpdate, saveRevision } from '../updates/revisions';
import { readWorkItem, trackWorkItem, tryChange } from '../updates/work-item';
import { toApprovalView, toApprovedHistory } from '../view/approval-view';
import { toAssumptionRows, toStatementRows } from '../view/assumption-view';
import { editableParameters, isUpdateId, parseEdits } from '../view/edits';
import { toCaseDetails } from '../view/case-detail';
import { toHistory } from '../view/history';
import { notDecided } from '../view/not-decided';
import { besideUpdate, requestSummary } from '../updates/request-panel';
import { issueSummary } from '../view/issue-summary';
import { toMapView } from '../view/map-view';
import {
  isApprovalId,
  parseApprovalId,
  parseAssessmentRequest,
  parseAssumptionRequest,
  parseConfirmRequest,
  parseImportRequest,
  parseNewUpdateRequest,
  parseResolveRequest,
  parseReviewRequest,
  parseSaveRequest,
  parseWithdrawRequest,
} from '../view/requests';
import { approvalRegister } from '../view/register-view';
import { toTestPlan } from '../view/test-plan';
import { toUpdateView } from '../view/update-view';
import { toWaysView } from '../view/ways-view';

const resolver = new Resolver();

interface ViewerContext {
  accountId?: string;
  extension?: { project?: { id?: string | number }; issue?: { id?: string | number } };
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const deps = (context: ViewerContext) => appDeps(context.accountId);

/** The space the viewer is in, or the one they picked on the page in the Apps menu. */
function projectId(context: ViewerContext, payload?: unknown): string | null {
  const id = context.extension?.project?.id ?? (payload as { spaceId?: unknown } | undefined)?.spaceId;
  return /^\d+$/.test(String(id ?? '')) ? String(id) : null;
}

/** Checks where issues can be created: the given space, or the one the viewer is in. */
async function issuePlan(id: string | null | undefined) {
  if (!id) return { error: 'Choose a Jira space first.' } as const;
  const preflight = await runPreflight(new ForgeJira(), id);
  if (!preflight.ready) return { error: preflight.reason } as const;
  return { plan: preflight.plan } as const;
}

/** Evidence on another update's build needs that update's permission too. */
async function reviewerOfEvidence(d: ReturnType<typeof deps>, updateId: string, buildIds: string[]): Promise<Reviewer> {
  const owners = buildIds.map(updateOfBuild).filter((id): id is string => id !== null);
  for (const id of new Set([updateId, ...owners])) {
    const reviewer = await reviewerFor(d, id);
    if (!reviewer.ok) return reviewer;
  }
  return { ok: true };
}

function guarded<T>(fn: (request: { payload: unknown; context: ViewerContext }) => Promise<T>) {
  return async (request: { payload: unknown; context: unknown }) => {
    try {
      return await fn({ payload: request.payload, context: (request.context ?? {}) as ViewerContext });
    } catch (error) {
      // Forge shows its "allow access" prompt for this one, but only if it stays uncaught.
      if (error instanceof NeedsAuthenticationError) throw error;
      console.error('Warrant resolver failed:', error);
      return { error: message(error) };
    }
  };
}

resolver.define('getSetupStatus', async () => ({ schema: await readSchemaStatus() }));

resolver.define('retrySchemaSetup', async () => {
  await requestSchemaSetup('retry');
  return { queued: true };
});

resolver.define(
  'getPreflight',
  guarded(async ({ payload, context }) => {
    const id = projectId(context, payload);
    if (!id) return { error: 'Choose a Jira space first.' };
    return { preflight: await runPreflight(new ForgeJira(), id) };
  }),
);

resolver.define(
  'listSpaces',
  guarded(async () => ({ spaces: await new ForgeJira().listSpaces() })),
);

resolver.define(
  'loadSample',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { error: 'The database is still being set up. Try again in a minute.' };
    const plan = await issuePlan(projectId(context, payload));
    if ('error' in plan) return { error: plan.error };
    const outcomes = await loadSample(deps(context), plan.plan);
    await loadSampleRequest(deps(context), plan.plan);
    return { outcomes };
  }),
);

resolver.define(
  'getSampleRequest',
  guarded(async ({ context }) => ({ request: (await schemaReady()) ? await sampleRequest(deps(context)) : null })),
);

resolver.define(
  'listUpdates',
  guarded(async ({ context }) => {
    const d = deps(context);
    const ready = await schemaReady();
    const stored = ready ? await d.store.listUpdates() : [];
    const visible = new Set((await visibleUpdates(d, stored)).map((u) => u.id));
    return { updates: knownUpdates(stored, visible) };
  }),
);

/** What the page shows of a review, whether it is stored or the bundled preview. */
function pageOf(result: UpdateResult, input: EvaluateInput, catalog: Catalog) {
  const { fromBuild, toBuild } = input.revision;
  return {
    approval: {
      id: catalog.approval.id,
      name: catalog.approval.name,
      regulation: catalog.approval.regulation,
      sample: catalog.approval.id === SAMPLE_APPROVAL_ID,
      cases: catalog.approval.cases,
      vehicleVariant: catalog.approval.vehicleVariant,
      testPlanRevision: catalog.approval.testPlanRevision,
      // The first build is the one the approval was granted on.
      runs: catalog.runs.filter((r) => r.buildId === catalog.builds[0]!.id).length,
    },
    view: toUpdateView(result, input),
    details: toCaseDetails(result, input),
    maps: editableParameters(catalog.parameters, fromBuild, toBuild).map((p) => toMapView(input, p)),
    newRunsNeeded: runsNeeded(result.cases),
    plan: toTestPlan(result, input),
    notDecided: notDecided(catalog, fromBuild, toBuild),
    ways: toWaysView(input, result),
  };
}

/** Rows a judge or a new user can try on the sample. */
function examplesFor(buildId: string) {
  const { vehicleVariant, testPlanRevision } = SAMPLE_CATALOG.approval;
  const row = { buildId, date: today(), vehicleVariant, testPlanRevision };
  return { examples: { failed: exampleFailedRow(row), labTable: exampleLabTable(row), oldSoftware: exampleOldSoftwareRow(row) } };
}

resolver.define(
  'getUpdateReview',
  guarded(async ({ payload, context }) => {
    const request = parseReviewRequest(payload);
    if (!request.ok) return { error: request.error };
    const { updateId } = request;
    const ready = await schemaReady();
    const d = deps(context);

    const access = ready ? await openUpdate(d, updateId) : { ok: true as const, canEdit: false };
    if (!access.ok) return { error: access.error, ...(access.deleted && { deleted: true }) };

    const review = ready ? await loadReview(d.store, updateId) : null;
    if (!review) {
      if (!SAMPLE_UPDATES.some((u) => u.id === updateId)) return { error: `${updateId} does not exist.` };
      const input = sampleInput(updateId);
      const result = evaluateUpdate(input);
      return {
        stored: false,
        canEdit: false,
        ...pageOf(result, input, SAMPLE_CATALOG),
        pace: { ...SAMPLE_PACE, example: true },
        movedOn: null,
        assumptions: toAssumptionRows(SAMPLE_CATALOG, NO_STORED_EVIDENCE, result, input.asOf),
        statements: [],
        records: [],
        tasks: {},
        taskable: [],
      };
    }

    const { result, input, catalog, stored, vector } = review;
    const [tasks, records, signatures, newest, pace] = await Promise.all([
      d.store.listTasks(updateId),
      d.store.listRecords(updateId),
      d.store.listSignatures(updateId),
      loadCatalog(d.store, catalog.approval.id),
      paceOf(d.store, catalog.approval.id),
    ]);
    const issues = tasks.length > 0 ? await d.jira.readIssues(tasks.map((t) => t.issueId)) : new Map();
    return {
      stored: true,
      canEdit: access.canEdit,
      revision: review.revision.revision,
      evidence: vector.evidence,
      assumptionsVersion: vector.assumptions,
      buildId: review.revision.buildId,
      issueKey: review.update.issueKey,
      ...pageOf(result, input, catalog),
      pace,
      movedOn:
        newest && newest.baseline.id !== catalog.baseline.id && newest.baseline.id !== review.revision.buildId
          ? { rxswin: newest.approval.rxswin, build: newest.baseline.id }
          : null,
      assumptions: toAssumptionRows(catalog, stored, result, input.asOf),
      statements: toStatementRows(catalog, stored, input.asOf),
      records: toRecordViews(records, review, signatures).map((r) => ({ ...r, mine: r.reviewer === d.actor })),
      ...(catalog.approval.id === SAMPLE_APPROVAL_ID && examplesFor(review.revision.buildId)),
      tasks: Object.fromEntries(
        tasks
          .filter((t) => issues.has(t.issueId))
          .map((t) => [
            t.caseId,
            { issueKey: t.issueKey, state: t.state, targetRevision: t.target.revision, status: issues.get(t.issueId)?.status ?? '' },
          ]),
      ),
      taskable: result.cases.filter((c) => TASKABLE.has(c.state)).map((c) => c.caseId),
    };
  }),
);

/** What lies around an update: the others it cannot ship with, and the same change on other vehicles. Apart, because it reads every approval. */
resolver.define(
  'getSurroundings',
  guarded(async ({ payload, context }) => {
    const request = parseReviewRequest(payload);
    if (!request.ok) return { error: request.error };
    const d = deps(context);
    const review = (await schemaReady()) ? await loadReview(d.store, request.updateId) : null;
    if (!review) return { risks: [], fleet: [] };
    const access = await openUpdate(d, request.updateId);
    if (!access.ok) return { error: access.error };
    const [risks, fleet] = await Promise.all([releaseRisks(d, review.update), fleetCheck(d, review.catalog, changeOf(review.catalog, review.revision))]);
    return { risks, fleet };
  }),
);

resolver.define(
  'getOverview',
  guarded(async ({ context }) => ((await schemaReady()) ? overview(deps(context)) : { rows: [], total: 0 })),
);

resolver.define(
  'getHistory',
  guarded(async ({ payload, context }) => {
    const request = parseReviewRequest(payload);
    if (!request.ok) return { error: request.error };
    if (!(await schemaReady())) return { entries: [] };
    const d = deps(context);
    const access = await openUpdate(d, request.updateId);
    if (!access.ok) return { error: access.error };
    const update = await d.store.getUpdate(request.updateId);
    const catalog = update && (await originalCatalog(d.store, update.approvalId));
    if (!update || !catalog) return { entries: [] };
    return { entries: toHistory(await d.store.listHistory(update.id, update.approvalId, update.createdMs, 100), catalog) };
  }),
);

/** The approval a request names, for someone who may open it. The sample is open to everyone. */
async function openApproval(d: ReturnType<typeof deps>, payload: unknown): Promise<{ catalog: Catalog } | { error: string }> {
  const request = parseApprovalId(payload);
  if (!request.ok) return { error: request.error };
  const { approvalId } = request;
  if (approvalId !== SAMPLE_APPROVAL_ID) {
    const approval = (await d.store.listApprovals()).find((a) => a.id === approvalId);
    const visible = approval && (await d.jira.readIssues([approval.issueId])).has(approval.issueId);
    if (!visible) return { error: `${approvalId} does not exist, or you cannot open its Jira work item.` };
  }
  const catalog = (await schemaReady()) ? await loadCatalog(d.store, approvalId) : approvalId === SAMPLE_APPROVAL_ID ? SAMPLE_CATALOG : null;
  return catalog ? { catalog } : { error: `${approvalId} does not exist.` };
}

resolver.define(
  'listApprovals',
  guarded(async ({ context }) => {
    const d = deps(context);
    const own = (await schemaReady()) ? await d.store.listApprovals() : [];
    const visible = own.length > 0 ? await d.jira.readIssues(own.map((a) => a.issueId)) : new Map();
    return {
      approvals: [
        { id: SAMPLE_APPROVAL_ID, name: SAMPLE_CATALOG.approval.name, issueKey: null },
        ...own.filter((a) => visible.has(a.issueId)).map(({ id, name, issueKey }) => ({ id, name, issueKey })),
      ],
    };
  }),
);

resolver.define(
  'getApproval',
  guarded(async ({ payload, context }) => {
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return opened;
    const ready = await schemaReady();
    const original = ready ? await originalCatalog(d.store, opened.catalog.approval.id) : null;
    return { approval: { ...toApprovalView(opened.catalog), history: original ? toApprovedHistory(original, await approvedSoftware(d.store, original)) : [] } };
  }),
);

resolver.define(
  'getRegister',
  guarded(async ({ payload, context }) => {
    const d = deps(context);
    if (!(await schemaReady())) return { rows: [] };
    const opened = await openApproval(d, payload);
    if ('error' in opened) return opened;
    return { rows: await approvalRegister(d, (await originalCatalog(d.store, opened.catalog.approval.id))!) };
  }),
);

resolver.define('getExampleApproval', async ({ payload }) => ({ draft: field(payload, 'vehicle') === 'truck' ? exampleTruck() : exampleApproval() }));

resolver.define(
  'checkApproval',
  guarded(async ({ payload }) => {
    const checked = checkApproval((payload as { draft?: unknown } | undefined)?.draft, latestToday());
    return checked.ok ? { ok: true, check: checked.check } : checked;
  }),
);

resolver.define(
  'createApproval',
  guarded(async ({ payload, context }) => {
    const { draft, retryOf } = (payload ?? {}) as { draft?: unknown; retryOf?: unknown };
    if (!(await schemaReady())) return { ok: false, errors: ['The database is still being set up.'] };
    const plan = await issuePlan(projectId(context, payload));
    if ('error' in plan) return { ok: false, errors: [plan.error] };
    return createApproval(deps(context), plan.plan, draft, today(), isApprovalId(retryOf) ? retryOf : null);
  }),
);

resolver.define(
  'addAssumption',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    const request = parseAssumptionRequest(payload, opened.catalog);
    if (!request.ok) return request;
    const editor = await approvalEditor(d, opened.catalog.approval.id);
    return editor.ok ? addAssumption(d, opened.catalog, request) : editor;
  }),
);

resolver.define(
  'addStatement',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    return addStatement(d, opened.catalog, (payload ?? {}) as { component?: unknown; to?: unknown; basis?: unknown });
  }),
);

resolver.define(
  'getAssumptionImpact',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    return assumptionImpact(d, opened.catalog, field(payload, 'assumptionId'));
  }),
);

resolver.define(
  'setPace',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    return setPace(d, opened.catalog.approval.id, (payload ?? {}) as { runsPerDay?: unknown; daysAfter?: unknown });
  }),
);

resolver.define(
  'withdrawAssumption',
  guarded(async ({ payload, context }) => {
    const request = parseWithdrawRequest(payload);
    if (!request.ok) return request;
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    const editor = await approvalEditor(d, opened.catalog.approval.id);
    return editor.ok ? withdrawAssumption(d, opened.catalog, request) : editor;
  }),
);

/** The catalog behind a stored update. */
async function catalogOf(d: ReturnType<typeof deps>, updateId: string): Promise<Catalog | null> {
  const update = await d.store.getUpdate(updateId);
  return update && originalCatalog(d.store, update.approvalId);
}

resolver.define(
  'saveRevision',
  guarded(async ({ payload, context }) => {
    const request = parseSaveRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const reviewer = await reviewerFor(d, request.updateId);
    if (!reviewer.ok) return reviewer;
    const edits = parseEdits(request.edits, (await catalogOf(d, request.updateId))?.parameters ?? []);
    if (!edits.ok) return edits;
    return saveRevision(d, { ...request, edits: edits.edits });
  }),
);

resolver.define(
  'rebaseUpdate',
  guarded(({ payload, context }) =>
    asReviewer(payload, context, (d, updateId) => rebaseUpdate(d, { updateId, baseRevision: Number((payload as { baseRevision?: unknown }).baseRevision) })),
  ),
);

resolver.define(
  'confirmTasks',
  guarded(async ({ payload, context }) => {
    const request = parseConfirmRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const reviewer = await reviewerFor(d, request.updateId);
    if (!reviewer.ok) return reviewer;
    // Tasks belong beside their update, whichever space the reviewer is looking from.
    const update = await d.store.getUpdate(request.updateId);
    const issue = update && (await d.jira.readIssues([update.issueId])).get(update.issueId);
    const plan = await issuePlan(issue?.projectId);
    if ('error' in plan) return { ok: false, error: plan.error };
    return confirmTasks(d, plan.plan, request);
  }),
);

resolver.define(
  'importRuns',
  guarded(async ({ payload, context }) => {
    const request = parseImportRequest(payload);
    if (!request.ok) return { ok: false, errors: [request.error] };
    if (!(await schemaReady())) return { ok: false, errors: ['The database is still being set up.'] };
    const d = deps(context);
    const catalog = await catalogOf(d, request.updateId);
    if (!catalog) return { ok: false, errors: [`${request.updateId} is not loaded.`] };
    const builds = [...catalog.builds, ...(await d.store.listBuilds(catalog.approval.id))];
    const rows = parseRunRows(request.text, { cases: catalog.approval.cases, builds, today: latestToday() });
    const reviewer = await reviewerOfEvidence(d, request.updateId, rows.ok ? rows.runs.map((r) => r.buildId) : []);
    if (!reviewer.ok) return { ok: false, errors: [reviewer.error] };
    return importRuns(d, catalog, request.text, request);
  }),
);

/** Runs something for the reviewer of an update. */
async function asReviewer<T extends { ok: boolean }>(
  payload: unknown,
  context: ViewerContext,
  act: (d: ReturnType<typeof deps>, updateId: string) => Promise<T>,
): Promise<T | { ok: false; error: string }> {
  const request = parseReviewRequest(payload);
  if (!request.ok) return request;
  if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
  const d = deps(context);
  const reviewer = await reviewerFor(d, request.updateId);
  return reviewer.ok ? act(d, request.updateId) : reviewer;
}

const field = (payload: unknown, key: string): string => {
  const v = (payload as Record<string, unknown> | undefined)?.[key];
  return typeof v === 'string' ? v : '';
};

resolver.define('attachSheet', guarded(({ payload, context }) => asReviewer(payload, context, attachSheet)));

resolver.define(
  'listResultFiles',
  guarded(({ payload, context }) => asReviewer(payload, context, async (d, id) => ({ ok: true as const, files: await resultFiles(d, id) }))),
);

resolver.define(
  'readResultFile',
  guarded(({ payload, context }) => asReviewer(payload, context, (d, id) => readResultFile(d, id, field(payload, 'fileId')))),
);

resolver.define(
  'recordResolution',
  guarded(async ({ payload, context }) => {
    const request = parseResolveRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const catalog = await catalogOf(d, request.updateId);
    if (!catalog) return { ok: false, error: `${request.updateId} is not loaded.` };
    const run = (await d.store.listRuns(catalog.approval.id)).find((r) => r.id === request.runId);
    const reviewer = await reviewerOfEvidence(d, request.updateId, run ? [run.buildId] : []);
    if (!reviewer.ok) return reviewer;
    return recordResolution(d, catalog, request);
  }),
);

resolver.define(
  'createUpdate',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    const request = parseNewUpdateRequest(payload, opened.catalog);
    if (!request.ok) return { ok: false, error: request.error };
    const plan = await issuePlan(projectId(context, payload));
    if ('error' in plan) return { ok: false, error: plan.error };
    return createUpdate(d, plan.plan, opened.catalog, request);
  }),
);

/** The ids of a release, from the page. Anything that is not an update id is left out. */
const releaseIds = (payload: unknown): string[] => {
  const ids = (payload as { updateIds?: unknown } | undefined)?.updateIds;
  return Array.isArray(ids) ? ids.filter(isUpdateId) : [];
};

resolver.define(
  'getJiraWork',
  guarded(async ({ payload, context }) =>
    (await schemaReady()) ? jiraWork(deps(context), projectId(context, payload)) : { releases: [], requests: [], more: false },
  ),
);

resolver.define(
  'checkRelease',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    return checkRelease(deps(context), releaseIds(payload));
  }),
);

resolver.define(
  'assessRelease',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const plan = await issuePlan(projectId(context, payload));
    if ('error' in plan) return { ok: false, error: plan.error };
    const retryOf = field(payload, 'retryOf');
    return assessRelease(deps(context), plan.plan, releaseIds(payload), isUpdateId(retryOf) ? retryOf : null);
  }),
);

/** The work item the viewer is on, or the one they named on the page, as a key or a link. */
const workItemOf = (context: ViewerContext, payload: unknown): string => {
  const id = context.extension?.issue?.id;
  if (id !== undefined) return String(id);
  return /[A-Za-z][A-Za-z0-9_]*-\d+/.exec(field(payload, 'workItem').split(/[?#]/)[0]!.split('/').at(-1)!)?.[0]?.toUpperCase() ?? '';
};

resolver.define(
  'readWorkItem',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up. Try again in a minute.' };
    const issue = workItemOf(context, payload);
    if (!issue) return { ok: false, error: 'Give the key of the work item, such as ABC-12.' };
    const { approvalId } = (payload ?? {}) as { approvalId?: unknown };
    return readWorkItem(deps(context), issue, isApprovalId(approvalId) ? approvalId : undefined);
  }),
);

resolver.define(
  'tryChange',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    const request = parseNewUpdateRequest(payload, opened.catalog);
    if (!request.ok) return { ok: false, error: request.error };
    const change = { parameters: request.edits, components: request.components };
    const [trial, fleet, risks] = await Promise.all([
      tryChange(d, opened.catalog, change),
      fleetCheck(d, opened.catalog, change),
      riskOfChange(d, opened.catalog, change),
    ]);
    return { ok: true, trial, fleet, risks };
  }),
);

resolver.define(
  'trackWorkItem',
  guarded(async ({ payload, context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const opened = await openApproval(d, payload);
    if ('error' in opened) return { ok: false, error: opened.error };
    const request = parseNewUpdateRequest(payload, opened.catalog);
    if (!request.ok) return { ok: false, error: request.error };
    const issue = await d.jira.readText(workItemOf(context, payload));
    if (!issue) return { ok: false, error: 'There is no such work item that you can open.' };
    return trackWorkItem(d, opened.catalog, {
      issue: { id: issue.id, key: issue.key },
      change: { parameters: request.edits, components: request.components },
    });
  }),
);

resolver.define(
  'startOver',
  guarded(async ({ context }) => {
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    return startOver(deps(context));
  }),
);

resolver.define(
  'saveAssessment',
  guarded(async ({ payload, context }) => {
    const request = parseAssessmentRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const reviewer = await reviewerFor(d, request.updateId);
    if (!reviewer.ok) return reviewer;
    const saved = await saveAssessment(d, request);
    return saved.ok ? { ok: true, id: saved.record.id } : saved;
  }),
);

resolver.define(
  'signAssessment',
  guarded(({ payload, context }) =>
    asReviewer(payload, context, (d, updateId) =>
      signAssessment(d, {
        updateId,
        recordId: field(payload, 'recordId'),
        digest: field(payload, 'digest'),
        decision: field(payload, 'decision') === 'objected' ? 'objected' : 'agreed',
        note: field(payload, 'note'),
      }),
    ),
  ),
);

/** Reading is enough here: the file holds what the page shows. */
resolver.define(
  'getFile',
  guarded(async ({ payload, context }) => {
    const request = parseReviewRequest(payload);
    if (!request.ok) return request;
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const access = await openUpdate(d, request.updateId);
    if (!access.ok) return { ok: false, error: access.error };
    const kind = (['dossier', 'record', 'sheet'] as FileKind[]).find((k) => k === field(payload, 'kind'));
    return kind ? fileToSave(d, request.updateId, kind, field(payload, 'recordId')) : { ok: false, error: 'Unknown file.' };
  }),
);

resolver.define(
  'postAssessment',
  guarded(({ payload, context }) => asReviewer(payload, context, (d, id) => postAssessment(d, id, field(payload, 'recordId')))),
);

resolver.define(
  'attachAssessment',
  guarded(({ payload, context }) => asReviewer(payload, context, (d, id) => attachAssessment(d, id, field(payload, 'recordId')))),
);

resolver.define(
  'attachDossier',
  guarded(({ payload, context }) => asReviewer(payload, context, (d, id) => attachDossier(d, id, field(payload, 'recordId')))),
);

resolver.define(
  'getIssueSummary',
  guarded(async ({ context }) => {
    const id = context.extension?.issue?.id;
    if (id === undefined) return { summary: null };
    if (!(await schemaReady())) return { error: 'Warrant is still setting up its database. Open this work item again in a minute.' };
    const d = deps(context);
    const summary = await issueSummary(d.store, String(id));
    // A re-test task may be visible to someone who cannot open the update it belongs to.
    if (summary && summary.kind !== 'approval') {
      const opened = await openUpdate(d, summary.updateId);
      if (!opened.ok) return { error: opened.error };
      if (summary.kind === 'update') return { summary, together: await besideUpdate(d, summary.updateId) };
    }
    // Not tracked: the answer for what its text asks for, so that nobody has to look for it.
    return { summary: summary ?? (await requestSummary(d, String(id))) };
  }),
);

export const handler = resolver.getDefinitions();
