import { NeedsAuthenticationError } from '@forge/api';
import Resolver from '@forge/resolver';
import { appDeps, schemaReady } from '../app/deps';
import { runsNeeded } from '../engine/effort';
import { evaluateUpdate } from '../engine/evaluate';
import { importRun } from '../evidence/import';
import { recordResolution } from '../evidence/resolve';
import { exampleFailedRow, parseRunRow } from '../evidence/run-row';
import { ForgeJira } from '../jira/forge-jira';
import { runPreflight } from '../jira/preflight';
import { saveAssessment } from '../records/assessment';
import { toRecordViews } from '../records/record-view';
import { BASELINE, SAMPLE_APPROVAL, SAMPLE_BUILDS, SAMPLE_UPDATES, sampleInput } from '../sample/aeb-sample';
import { loadSample } from '../sample/loader';
import { readSchemaStatus, requestSchemaSetup } from '../setup/schema';
import { confirmTasks, TASKABLE } from '../tasks/confirm';
import { openUpdate, reviewerFor, updateOfBuild, type Reviewer } from '../updates/access';
import { createUpdate } from '../updates/create';
import { startOver } from '../updates/reset';
import { loadReview, storedEvidence } from '../updates/review';
import { saveRevision } from '../updates/revisions';
import { editableParameters, parsePreviewRequest } from '../view/edits';
import { toCaseDetails } from '../view/case-detail';
import { issueSummary } from '../view/issue-summary';
import { toMapView } from '../view/map-view';
import {
  parseAssessmentRequest,
  parseConfirmRequest,
  parseImportRequest,
  parseNewUpdateRequest,
  parseResolveRequest,
  parseSaveRequest,
} from '../view/requests';
import { toUpdateView } from '../view/update-view';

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
async function reviewerOfEvidence(d: ReturnType<typeof deps>, updateId: string, buildId: string | null): Promise<Reviewer> {
  const owner = buildId ? updateOfBuild(buildId) : null;
  for (const id of new Set([updateId, ...(owner ? [owner] : [])])) {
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
    return { outcomes: await loadSample(deps(context), plan.plan) };
  }),
);

resolver.define(
  'listUpdates',
  guarded(async ({ context }) => {
    const d = deps(context);
    const stored = (await schemaReady()) ? await d.store.listUpdates() : [];
    const visible = stored.length > 0 ? await d.jira.readIssues(stored.map((u) => u.issueId)) : new Map();
    const known = stored.length > 0 ? stored : SAMPLE_UPDATES.map((u) => ({ ...u, issueId: '', issueKey: '', currentRevision: 0 }));
    return {
      loaded: stored.length > 0,
      updates: known.map((u) => ({
        id: u.id,
        // Updates stored before titles were kept take the sample's.
        summary: u.summary || (SAMPLE_UPDATES.find((s) => s.id === u.id)?.summary ?? ''),
        stored: stored.length > 0,
        issueKey: visible.has(u.issueId) ? u.issueKey : null,
        currentRevision: u.currentRevision,
      })),
    };
  }),
);

resolver.define(
  'getUpdateReview',
  guarded(async ({ payload, context }) => {
    const request = parsePreviewRequest(payload);
    if (!request.ok) return { error: request.error };
    const ready = await schemaReady();
    const d = deps(context);

    const access = ready ? await openUpdate(d, request.updateId) : { ok: true as const, canEdit: false };
    if (!access.ok) return { error: access.error, ...(access.deleted && { deleted: true }) };

    const review = ready ? await loadReview(d.store, request.updateId, request.edits) : null;
    if (!review) {
      if (!SAMPLE_UPDATES.some((u) => u.id === request.updateId)) return { error: `${request.updateId} does not exist.` };
      const input = sampleInput(request.updateId, request.edits, ready ? await storedEvidence(d.store) : undefined);
      const result = evaluateUpdate(input);
      return {
        stored: false,
        canEdit: false,
        view: toUpdateView(result, input),
        details: toCaseDetails(result, input),
        maps: editableParameters(input.revision.fromBuild, input.revision.toBuild).map((p) => toMapView(input, p)),
        newRunsNeeded: runsNeeded(result.cases),
        approvedController: BASELINE.components['aeb-ctrl'],
        records: [],
        tasks: {},
        taskable: [],
      };
    }

    const [tasks, records] = await Promise.all([d.store.listTasks(request.updateId), d.store.listRecords(request.updateId)]);
    const issues = tasks.length > 0 ? await d.jira.readIssues(tasks.map((t) => t.issueId)) : new Map();
    const view = toUpdateView(review.result, review.input);
    return {
      stored: true,
      canEdit: access.canEdit,
      revision: review.revision.revision,
      evidence: review.vector.evidence,
      buildId: review.revision.buildId,
      issueKey: review.update.issueKey,
      view,
      details: toCaseDetails(review.result, review.input),
      maps: editableParameters(review.input.revision.fromBuild, review.input.revision.toBuild).map((p) => toMapView(review.input, p)),
      newRunsNeeded: runsNeeded(review.result.cases),
      approvedController: BASELINE.components['aeb-ctrl'],
      records: toRecordViews(records, review.vector),
      example: exampleFailedRow({
        buildId: review.revision.buildId,
        date: new Date().toISOString().slice(0, 10),
        vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
        testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
      }),
      tasks: Object.fromEntries(
        tasks
          .filter((t) => issues.has(t.issueId))
          .map((t) => [
            t.caseId,
            { issueKey: t.issueKey, state: t.state, targetRevision: t.target.revision, status: issues.get(t.issueId)?.status ?? '' },
          ]),
      ),
      taskable: view.rows.filter((r) => TASKABLE.has(r.state)).map((r) => r.caseId),
    };
  }),
);

resolver.define(
  'saveRevision',
  guarded(async ({ payload, context }) => {
    const request = parseSaveRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const reviewer = await reviewerFor(d, request.updateId);
    if (!reviewer.ok) return reviewer;
    return saveRevision({ store: d.store, nowMs: d.nowMs, actor: d.actor }, request);
  }),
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
  'importRun',
  guarded(async ({ payload, context }) => {
    const request = parseImportRequest(payload);
    if (!request.ok) return { ok: false, errors: [request.error] };
    if (!(await schemaReady())) return { ok: false, errors: ['The database is still being set up.'] };
    const d = deps(context);
    const builds = [...SAMPLE_BUILDS, ...(await d.store.listBuilds())];
    const row = parseRunRow(request.text, { builds, today: new Date().toISOString().slice(0, 10) });
    const reviewer = await reviewerOfEvidence(d, request.updateId, row.ok ? row.run.buildId : null);
    if (!reviewer.ok) return { ok: false, errors: [reviewer.error] };
    return importRun({ store: d.store, nowMs: d.nowMs, actor: d.actor }, request.text);
  }),
);

resolver.define(
  'recordResolution',
  guarded(async ({ payload, context }) => {
    const request = parseResolveRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const d = deps(context);
    const run = (await d.store.listRuns()).find((r) => r.id === request.runId);
    const reviewer = await reviewerOfEvidence(d, request.updateId, run?.buildId ?? null);
    if (!reviewer.ok) return reviewer;
    return recordResolution({ store: d.store, nowMs: d.nowMs, actor: d.actor }, request);
  }),
);

resolver.define(
  'createUpdate',
  guarded(async ({ payload, context }) => {
    const request = parseNewUpdateRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const plan = await issuePlan(projectId(context, payload));
    if ('error' in plan) return { ok: false, error: plan.error };
    return createUpdate(deps(context), plan.plan, request);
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
    const saved = await saveAssessment({ store: d.store, nowMs: d.nowMs, actor: d.actor }, request);
    return saved.ok ? { ok: true, id: saved.record.id } : saved;
  }),
);

resolver.define(
  'getIssueSummary',
  guarded(async ({ context }) => {
    const id = context.extension?.issue?.id;
    if (id === undefined || !(await schemaReady())) return { summary: null };
    const d = deps(context);
    const summary = await issueSummary(d.store, String(id));
    // A re-test task may be visible to someone who cannot open the update it belongs to.
    if (summary && !(await openUpdate(d, summary.updateId)).ok) return { summary: null };
    return { summary };
  }),
);

export const handler = resolver.getDefinitions();
