import Resolver from '@forge/resolver';
import { evaluateUpdate } from '../engine/evaluate';
import { SqlStore } from '../db/sql-store';
import { importRun } from '../evidence/import';
import { recordResolution } from '../evidence/resolve';
import { exampleFailedRow } from '../evidence/run-row';
import { ForgeJira } from '../jira/forge-jira';
import { runPreflight } from '../jira/preflight';
import { SAMPLE_APPROVAL, SAMPLE_BUILDS, SAMPLE_UPDATES, sampleInput } from '../sample/aeb-sample';
import { loadSample } from '../sample/loader';
import { readSchemaStatus, requestSchemaSetup } from '../setup/schema';
import { confirmTasks, TASKABLE } from '../tasks/confirm';
import { loadReview, storedEvidence } from '../updates/review';
import { saveRevision } from '../updates/revisions';
import { editableParameters, parsePreviewRequest } from '../view/edits';
import { toCaseDetails } from '../view/case-detail';
import { parseConfirmRequest, parseImportRequest, parseResolveRequest, parseSaveRequest } from '../view/requests';
import { toUpdateView } from '../view/update-view';

const resolver = new Resolver();

interface ViewerContext {
  accountId?: string;
  extension?: { project?: { id?: string | number } };
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function store() {
  return new SqlStore({
    approvalId: SAMPLE_APPROVAL.id,
    baselineBuildId: SAMPLE_BUILDS[0]!.id,
    lineage: SAMPLE_APPROVAL.baselineLineage,
    rxswin: SAMPLE_APPROVAL.rxswin,
  });
}

function deps(context: ViewerContext) {
  return {
    store: store(),
    jira: new ForgeJira(),
    nowMs: () => Date.now(),
    newId: () => crypto.randomUUID(),
    actor: context.accountId ?? 'unknown',
  };
}

function projectId(context: ViewerContext): string | null {
  const id = context.extension?.project?.id;
  return id === undefined || id === null ? null : String(id);
}

async function schemaReady(): Promise<boolean> {
  return (await readSchemaStatus()).state === 'ready';
}

/** Runs the preflight for the viewer's project; returns the issue plan or a user-facing error. */
async function issuePlan(context: ViewerContext) {
  const id = projectId(context);
  if (!id) return { error: 'Open Warrant from a Jira space to create issues.' } as const;
  const preflight = await runPreflight(new ForgeJira(), id);
  if (!preflight.ready) return { error: preflight.reason } as const;
  return { plan: preflight.plan } as const;
}

function guarded<T>(fn: (request: { payload: unknown; context: ViewerContext }) => Promise<T>) {
  return async (request: { payload: unknown; context: unknown }) => {
    try {
      return await fn({ payload: request.payload, context: (request.context ?? {}) as ViewerContext });
    } catch (error) {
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
  guarded(async ({ context }) => {
    const id = projectId(context);
    if (!id) return { error: 'Open Warrant from a Jira space.' };
    return { preflight: await runPreflight(new ForgeJira(), id) };
  }),
);

resolver.define(
  'loadSample',
  guarded(async ({ context }) => {
    if (!(await schemaReady())) return { error: 'The database is still being set up. Try again in a minute.' };
    const plan = await issuePlan(context);
    if ('error' in plan) return { error: plan.error };
    return { outcomes: await loadSample(deps(context), plan.plan) };
  }),
);

resolver.define(
  'listUpdates',
  guarded(async () => {
    const stored = (await schemaReady()) ? await store().listUpdates() : [];
    return {
      loaded: stored.length > 0,
      updates: SAMPLE_UPDATES.map((u) => {
        const s = stored.find((x) => x.id === u.id);
        return {
          id: u.id,
          summary: u.summary,
          editable: editableParameters(u.id),
          stored: Boolean(s),
          issueKey: s?.issueKey ?? null,
          currentRevision: s?.currentRevision ?? null,
        };
      }),
    };
  }),
);

resolver.define(
  'getUpdateReview',
  guarded(async ({ payload }) => {
    const request = parsePreviewRequest(payload);
    if (!request.ok) return { error: request.error };
    const ready = await schemaReady();
    const review = ready ? await loadReview(store(), request.updateId, request.edits) : null;
    if (!review) {
      const input = sampleInput(request.updateId, request.edits, ready ? await storedEvidence(store()) : undefined);
      const result = evaluateUpdate(input);
      return { stored: false, view: toUpdateView(result, input), details: toCaseDetails(result, input), tasks: {}, taskable: [] };
    }
    const tasks = await store().listTasks(request.updateId);
    const view = toUpdateView(review.result, review.input);
    return {
      stored: true,
      revision: review.revision.revision,
      buildId: review.revision.buildId,
      issueKey: review.update.issueKey,
      view,
      details: toCaseDetails(review.result, review.input),
      example: exampleFailedRow({
        buildId: review.revision.buildId,
        date: new Date().toISOString().slice(0, 10),
        vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
        testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
      }),
      tasks: Object.fromEntries(
        tasks.map((t) => [t.caseId, { issueKey: t.issueKey, state: t.state, targetRevision: t.target.revision }]),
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
    return saveRevision({ store: d.store, nowMs: d.nowMs, actor: d.actor }, request);
  }),
);

resolver.define(
  'confirmTasks',
  guarded(async ({ payload, context }) => {
    const request = parseConfirmRequest(payload);
    if (!request.ok) return { ok: false, error: request.error };
    if (!(await schemaReady())) return { ok: false, error: 'The database is still being set up.' };
    const plan = await issuePlan(context);
    if ('error' in plan) return { ok: false, error: plan.error };
    return confirmTasks(deps(context), plan.plan, request);
  }),
);

resolver.define(
  'importRun',
  guarded(async ({ payload, context }) => {
    const request = parseImportRequest(payload);
    if (!request.ok) return { ok: false, errors: [request.error] };
    if (!(await schemaReady())) return { ok: false, errors: ['The database is still being set up.'] };
    const d = deps(context);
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
    return recordResolution({ store: d.store, nowMs: d.nowMs, actor: d.actor }, request);
  }),
);

export const handler = resolver.getDefinitions();
