import { invoke } from '@forge/bridge';
import type { AssumptionOutcome } from '../approvals/assumptions';
import type { KnownPace } from '../approvals/pace';
import type { ApprovalCheck, ApprovalDraft, CreateApprovalOutcome } from '../approvals/setup';
import type { TestCase } from '../engine/types';
import type { ResultFile } from '../evidence/files';
import type { ImportOutcome } from '../evidence/import';
import type { ResolutionKind, ResolveOutcome } from '../evidence/resolve';
import type { ProjectInfo } from '../jira/port';
import type { PreflightResult } from '../jira/preflight';
import type { FileKind, FileToSave } from '../records/download';
import type { RecordView } from '../records/record-labels';
import type { AssessmentAnswers } from '../records/types';
import type { LoadOutcome } from '../sample/loader';
import type { SchemaReport } from '../setup/schema';
import type { TaskState } from '../store/types';
import type { ConfirmResult } from '../tasks/confirm';
import type { AssumptionImpact } from '../updates/assumption-impact';
import type { CreateUpdateOutcome } from '../updates/create';
import type { FleetRow } from '../updates/fleet';
import type { KnownUpdate } from '../updates/known';
import type { Overview } from '../updates/overview';
import type { JiraWork } from '../updates/jira-work';
import type { ReleaseOutcome, ReleaseRisk } from '../updates/release';
import type { ResetOutcome } from '../updates/reset';
import type { SaveOutcome } from '../updates/revisions';
import type { TrialView } from '../updates/trial';
import type { TrackOutcome, WorkItemReading } from '../updates/work-item';
import type { ApprovalView, ApprovedHistoryRow } from '../view/approval-view';
import type { AssumptionRow, StatementRow } from '../view/assumption-view';
import type { CaseDetail } from '../view/case-detail';
import type { HistoryLine } from '../view/history';
import type { RequestSummary } from '../updates/request-panel';
import type { IssueSummary } from '../view/issue-summary';
import type { MapView } from '../view/map-view';
import type { OpenQuestion } from '../view/not-decided';
import type { RegisterRow } from '../view/register-view';
import type { TestPlan } from '../view/test-plan';
import type { UpdateView } from '../view/update-view';
import type { WaysView } from '../view/ways-view';

// invoke() only wraps the body when metadata is requested, which these calls never do.
async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke<T>(key, payload)) as T;
}

type Failure = { error: string; deleted?: boolean };
type Outcome<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface ApprovalSummary {
  id: string;
  name: string;
  /** Null for the bundled sample. */
  issueKey: string | null;
}

/** A change as a form holds it: values and component versions as typed. */
export interface ChangeEdits {
  approvalId: string;
  edits: Record<string, string>;
  components: Record<string, string>;
}

export type UpdateSummary = KnownUpdate;

export interface TaskCell {
  issueKey: string;
  state: TaskState;
  targetRevision: number;
  /** The task's status in Jira. */
  status: string;
}

export interface Examples {
  /** A failed run: stationary car, 40 km/h. */
  failed: string;
  /** A passing run in a lab's own columns. */
  labTable: string;
  /** A passing run whose timing fits the approved software. */
  oldSoftware: string;
}

export interface UpdateReview {
  stored: boolean;
  /** Whether the viewer can edit the update's issue, and so act as its reviewer. */
  canEdit: boolean;
  revision?: number;
  /** Version of the evidence the review was computed from. */
  evidence?: number;
  assumptionsVersion?: string;
  buildId?: string;
  issueKey?: string;
  approval: { id: string; name: string; regulation: string; sample: boolean; cases: TestCase[]; vehicleVariant: string; testPlanRevision: string; /** Runs driven with the approved software. */ runs: number };
  view: UpdateView;
  details: Record<string, CaseDetail>;
  /** One per value a reviewer can try, the changed ones first. */
  maps: MapView[];
  newRunsNeeded: number;
  plan: TestPlan;
  /** How fast the team drives. Null until someone says so. */
  pace: KnownPace | null;
  ways: WaysView;
  /** What the regulation also asks for and Warrant does not decide. */
  notDecided: OpenQuestion[];
  /** The newest approved software, when this update starts from an older one. */
  movedOn: { rxswin: string; build: string } | null;
  assumptions: AssumptionRow[];
  /** What engineers said about new versions of components. */
  statements: StatementRow[];
  /** Newest first. `mine` marks the ones the viewer saved, which someone else has to sign. */
  records: Array<RecordView & { mine: boolean }>;
  /** Runs on the current build, ready to paste. For the sample only. */
  examples?: Examples;
  tasks: Record<string, TaskCell>;
  taskable: string[];
}

export interface Surroundings {
  /** Updates that do not fit into one release with this one. */
  risks: ReleaseRisk[];
  /** The same change on the other vehicles. */
  fleet: FleetRow[];
}

export const api = {
  getSetupStatus: () => call<{ schema: SchemaReport }>('getSetupStatus'),
  retrySchemaSetup: () => call<{ queued: boolean }>('retrySchemaSetup'),
  listSpaces: () => call<{ spaces: ProjectInfo[] } | Failure>('listSpaces'),
  getPreflight: (spaceId: string | null) => call<{ preflight: PreflightResult } | Failure>('getPreflight', { spaceId }),
  loadSample: (spaceId: string | null) => call<{ outcomes: LoadOutcome[] } | Failure>('loadSample', { spaceId }),
  listUpdates: () => call<{ updates: UpdateSummary[] } | Failure>('listUpdates'),
  getUpdateReview: (updateId: string) => call<UpdateReview | Failure>('getUpdateReview', { updateId }),
  getSurroundings: (updateId: string) => call<Surroundings | Failure>('getSurroundings', { updateId }),
  getOverview: () => call<Overview | Failure>('getOverview'),
  getHistory: (updateId: string) => call<{ entries: HistoryLine[] } | Failure>('getHistory', { updateId }),
  listApprovals: () => call<{ approvals: ApprovalSummary[] } | Failure>('listApprovals'),
  getApproval: (approvalId: string) => call<{ approval: ApprovalView & { history: ApprovedHistoryRow[] } } | Failure>('getApproval', { approvalId }),
  getExampleApproval: (vehicle: 'van' | 'truck') => call<{ draft: ApprovalDraft }>('getExampleApproval', { vehicle }),
  checkApproval: (draft: ApprovalDraft) => call<{ ok: true; check: ApprovalCheck } | { ok: false; errors: string[] } | Failure>('checkApproval', { draft }),
  createApproval: (draft: ApprovalDraft, retryOf: string | null, spaceId: string | null) =>
    call<CreateApprovalOutcome | Failure>('createApproval', { draft, retryOf, spaceId }),
  addAssumption: (request: { approvalId: string; parameter: string; lo: string; hi: string; caseIds: string[]; basis: string; expiresAt: string }) =>
    call<AssumptionOutcome>('addAssumption', request),
  addStatement: (approvalId: string, component: string, to: string, basis: string) => call<AssumptionOutcome>('addStatement', { approvalId, component, to, basis }),
  getAssumptionImpact: (approvalId: string, assumptionId: string) => call<AssumptionImpact>('getAssumptionImpact', { approvalId, assumptionId }),
  withdrawAssumption: (approvalId: string, assumptionId: string, reason: string) =>
    call<AssumptionOutcome>('withdrawAssumption', { approvalId, assumptionId, reason }),
  setPace: (approvalId: string, runsPerDay: string, daysAfter: string) => call<Outcome<object>>('setPace', { approvalId, runsPerDay, daysAfter }),
  saveRevision: (updateId: string, baseRevision: number, edits: Record<string, string>) =>
    call<SaveOutcome>('saveRevision', { updateId, baseRevision, edits }),
  rebaseUpdate: (updateId: string, baseRevision: number) => call<SaveOutcome>('rebaseUpdate', { updateId, baseRevision }),
  confirmTasks: (updateId: string, revision: number, caseIds: string[]) =>
    call<ConfirmResult>('confirmTasks', { updateId, revision, caseIds }),
  importRuns: async (updateId: string, text: string, softwareConfirmed: boolean): Promise<ImportOutcome> => {
    const r = await call<ImportOutcome | Failure>('importRuns', { updateId, text, softwareConfirmed });
    return 'error' in r ? { ok: false, errors: [r.error] } : r;
  },
  attachSheet: (updateId: string) => call<Outcome<{ issueKey: string; name: string }>>('attachSheet', { updateId }),
  listResultFiles: (updateId: string) => call<Outcome<{ files: ResultFile[] }>>('listResultFiles', { updateId }),
  readResultFile: (updateId: string, fileId: string) => call<Outcome<{ text: string }>>('readResultFile', { updateId, fileId }),
  attachAssessment: (updateId: string, recordId: string) =>
    call<Outcome<{ issueKey: string; name: string }>>('attachAssessment', { updateId, recordId }),
  attachDossier: (updateId: string, recordId: string) =>
    call<Outcome<{ issueKey: string; name: string }>>('attachDossier', { updateId, recordId }),
  getRegister: (approvalId: string) => call<{ rows: RegisterRow[] } | Failure>('getRegister', { approvalId }),
  recordResolution: (updateId: string, runId: string, kind: ResolutionKind, technicalServiceRef: string, note: string) =>
    call<ResolveOutcome>('recordResolution', { updateId, runId, kind, technicalServiceRef, note }),
  createUpdate: (request: {
    approvalId: string;
    title: string;
    edits: Record<string, string>;
    components: Record<string, string>;
    retryOf: string | null;
    spaceId: string | null;
  }) => call<CreateUpdateOutcome>('createUpdate', request),
  readWorkItem: (request: { workItem?: string; approvalId?: string }) => call<Outcome<WorkItemReading>>('readWorkItem', request),
  tryChange: (change: ChangeEdits) => call<Outcome<{ trial: TrialView; fleet: FleetRow[]; risks: ReleaseRisk[] }>>('tryChange', { ...change }),
  trackWorkItem: (change: ChangeEdits & { workItem?: string }) => call<TrackOutcome>('trackWorkItem', { ...change }),
  getJiraWork: (spaceId: string | null) => call<JiraWork | Failure>('getJiraWork', { spaceId }),
  getSampleRequest: () => call<{ request: { issueKey: string; updateId: string | null } | null } | Failure>('getSampleRequest'),
  checkRelease: (updateIds: string[]) => call<ReleaseOutcome>('checkRelease', { updateIds }),
  assessRelease: (updateIds: string[], retryOf: string | null, spaceId: string | null) =>
    call<CreateUpdateOutcome>('assessRelease', { updateIds, retryOf, spaceId }),
  startOver: () => call<ResetOutcome>('startOver'),
  saveAssessment: (updateId: string, revision: number, evidence: number, assumptions: string, answers: AssessmentAnswers) =>
    call<{ ok: true; id: string } | { ok: false; error: string }>('saveAssessment', { updateId, revision, evidence, assumptions, answers }),
  getFile: (updateId: string, kind: FileKind, recordId = '') => call<FileToSave>('getFile', { updateId, kind, recordId }),
  signAssessment: (updateId: string, request: { recordId: string; digest: string; decision: 'agreed' | 'objected'; note: string }) =>
    call<Outcome<object>>('signAssessment', { updateId, ...request }),
  postAssessment: (updateId: string, recordId: string) =>
    call<{ ok: true; issueKey: string } | { ok: false; error: string }>('postAssessment', { updateId, recordId }),
  /** `together`: what the update on this work item cannot ship with, a sentence for each other update. */
  getIssueSummary: () => call<{ summary: IssueSummary | RequestSummary | null; together?: string[] } | Failure>('getIssueSummary'),
};

export const failed = <T extends object>(r: T | Failure): r is Failure => 'error' in r && typeof r.error === 'string';

export const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');
