import { invoke } from '@forge/bridge';
import type { SchemaReport } from '../setup/schema';
import type { EditableParameter } from '../view/edits';
import type { UpdateView } from '../view/update-view';

// invoke() only wraps the body when metadata is requested, which these calls never do.
async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke<T>(key, payload)) as T;
}

export interface SampleUpdateSummary {
  id: string;
  summary: string;
  editable: EditableParameter[];
}

export const api = {
  getSetupStatus: () => call<{ schema: SchemaReport }>('getSetupStatus'),
  retrySchemaSetup: () => call<{ queued: boolean }>('retrySchemaSetup'),
  listSampleUpdates: () => call<{ updates: SampleUpdateSummary[] }>('listSampleUpdates'),
  previewSampleUpdate: (updateId: string, edits: Record<string, string>) =>
    call<{ view?: UpdateView; error?: string }>('previewSampleUpdate', { updateId, edits }),
};
