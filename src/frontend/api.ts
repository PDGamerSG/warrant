import { invoke } from '@forge/bridge';
import type { ImportOutcome } from '../evidence/import';
import type { ResolutionKind, ResolveOutcome } from '../evidence/resolve';
import type { PreflightResult } from '../jira/preflight';
import type { LoadOutcome } from '../sample/loader';
import type { SchemaReport } from '../setup/schema';
import type { TaskState } from '../store/types';
import type { ConfirmResult } from '../tasks/confirm';
import type { SaveOutcome } from '../updates/revisions';
import type { EditableParameter } from '../view/edits';
import type { CaseDetail } from '../view/case-detail';
import type { UpdateView } from '../view/update-view';

// invoke() only wraps the body when metadata is requested, which these calls never do.
async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke<T>(key, payload)) as T;
}

type Failure = { error: string };

export interface UpdateSummary {
  id: string;
  summary: string;
  editable: EditableParameter[];
  stored: boolean;
  issueKey: string | null;
  currentRevision: number | null;
}

export interface TaskCell {
  issueKey: string;
  state: TaskState;
  targetRevision: number;
}

export interface UpdateReview {
  stored: boolean;
  revision?: number;
  buildId?: string;
  issueKey?: string;
  view: UpdateView;
  details: Record<string, CaseDetail>;
  /** A failed stationary 40 km/h run on the current build, ready to paste. */
  example?: string;
  tasks: Record<string, TaskCell>;
  taskable: string[];
}

export const api = {
  getSetupStatus: () => call<{ schema: SchemaReport }>('getSetupStatus'),
  retrySchemaSetup: () => call<{ queued: boolean }>('retrySchemaSetup'),
  getPreflight: () => call<{ preflight: PreflightResult } | Failure>('getPreflight'),
  loadSample: () => call<{ outcomes: LoadOutcome[] } | Failure>('loadSample'),
  listUpdates: () => call<{ loaded: boolean; updates: UpdateSummary[] } | Failure>('listUpdates'),
  getUpdateReview: (updateId: string, edits: Record<string, string>) =>
    call<UpdateReview | Failure>('getUpdateReview', { updateId, edits }),
  saveRevision: (updateId: string, baseRevision: number, edits: Record<string, string>) =>
    call<SaveOutcome>('saveRevision', { updateId, baseRevision, edits }),
  confirmTasks: (updateId: string, revision: number, caseIds: string[]) =>
    call<ConfirmResult>('confirmTasks', { updateId, revision, caseIds }),
  importRun: (text: string) => call<ImportOutcome>('importRun', { text }),
  recordResolution: (runId: string, kind: ResolutionKind, note: string) =>
    call<ResolveOutcome>('recordResolution', { runId, kind, note }),
};

export const failed = <T extends object>(r: T | Failure): r is Failure => 'error' in r && typeof r.error === 'string';
