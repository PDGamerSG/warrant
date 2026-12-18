import { invoke } from '@forge/bridge';
import type { ImportOutcome } from '../evidence/import';
import type { ResolutionKind, ResolveOutcome } from '../evidence/resolve';
import type { ProjectInfo } from '../jira/port';
import type { PreflightResult } from '../jira/preflight';
import type { RecordView } from '../records/record-labels';
import type { AssessmentAnswers } from '../records/types';
import type { LoadOutcome } from '../sample/loader';
import type { SchemaReport } from '../setup/schema';
import type { TaskState } from '../store/types';
import type { ConfirmResult } from '../tasks/confirm';
import type { CreateUpdateOutcome } from '../updates/create';
import type { ResetOutcome } from '../updates/reset';
import type { SaveOutcome } from '../updates/revisions';
import type { CaseDetail } from '../view/case-detail';
import type { IssueSummary } from '../view/issue-summary';
import type { MapView } from '../view/map-view';
import type { UpdateView } from '../view/update-view';

// invoke() only wraps the body when metadata is requested, which these calls never do.
async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke<T>(key, payload)) as T;
}

type Failure = { error: string; deleted?: boolean };

export interface UpdateSummary {
  id: string;
  summary: string;
  stored: boolean;
  issueKey: string | null;
  currentRevision: number | null;
}

export interface TaskCell {
  issueKey: string;
  state: TaskState;
  targetRevision: number;
  /** The task's status in Jira. */
  status: string;
}

export interface UpdateReview {
  stored: boolean;
  /** Whether the viewer can edit the update's issue, and so act as its reviewer. */
  canEdit: boolean;
  revision?: number;
  /** Version of the evidence the review was computed from. */
  evidence?: number;
  buildId?: string;
  issueKey?: string;
  view: UpdateView;
  details: Record<string, CaseDetail>;
  /** One per value a reviewer can try, the changed ones first. */
  maps: MapView[];
  newRunsNeeded: number;
  /** Version of the braking controller in the approved software. */
  approvedController: string;
  records: RecordView[];
  /** A failed stationary 40 km/h run on the current build, ready to paste. */
  example?: string;
  tasks: Record<string, TaskCell>;
  taskable: string[];
}

export const api = {
  getSetupStatus: () => call<{ schema: SchemaReport }>('getSetupStatus'),
  retrySchemaSetup: () => call<{ queued: boolean }>('retrySchemaSetup'),
  listSpaces: () => call<{ spaces: ProjectInfo[] } | Failure>('listSpaces'),
  getPreflight: (spaceId: string | null) => call<{ preflight: PreflightResult } | Failure>('getPreflight', { spaceId }),
  loadSample: (spaceId: string | null) => call<{ outcomes: LoadOutcome[] } | Failure>('loadSample', { spaceId }),
  listUpdates: () => call<{ loaded: boolean; updates: UpdateSummary[] } | Failure>('listUpdates'),
  getUpdateReview: (updateId: string, edits: Record<string, string>) =>
    call<UpdateReview | Failure>('getUpdateReview', { updateId, edits }),
  saveRevision: (updateId: string, baseRevision: number, edits: Record<string, string>) =>
    call<SaveOutcome>('saveRevision', { updateId, baseRevision, edits }),
  confirmTasks: (updateId: string, revision: number, caseIds: string[]) =>
    call<ConfirmResult>('confirmTasks', { updateId, revision, caseIds }),
  importRun: async (updateId: string, text: string): Promise<ImportOutcome> => {
    const r = await call<ImportOutcome | Failure>('importRun', { updateId, text });
    return 'error' in r ? { ok: false, errors: [r.error] } : r;
  },
  recordResolution: (updateId: string, runId: string, kind: ResolutionKind, technicalServiceRef: string, note: string) =>
    call<ResolveOutcome>('recordResolution', { updateId, runId, kind, technicalServiceRef, note }),
  createUpdate: (title: string, edits: Record<string, string>, controllerVersion: string, retryOf: string | null, spaceId: string | null) =>
    call<CreateUpdateOutcome>('createUpdate', { title, edits, controllerVersion, retryOf, spaceId }),
  startOver: () => call<ResetOutcome>('startOver'),
  saveAssessment: (updateId: string, revision: number, evidence: number, answers: AssessmentAnswers) =>
    call<{ ok: true; id: string } | { ok: false; error: string }>('saveAssessment', { updateId, revision, evidence, answers }),
  getIssueSummary: () => call<{ summary: IssueSummary | null } | Failure>('getIssueSummary'),
};

export const failed = <T extends object>(r: T | Failure): r is Failure => 'error' in r && typeof r.error === 'string';

export const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');
