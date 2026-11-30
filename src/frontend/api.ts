import { invoke } from '@forge/bridge';
import type { SchemaReport } from '../setup/schema';

// invoke() only wraps the body when metadata is requested, which these calls never do.
async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke<T>(key, payload)) as T;
}

export const api = {
  getSetupStatus: () => call<{ schema: SchemaReport }>('getSetupStatus'),
  retrySchemaSetup: () => call<{ queued: boolean }>('retrySchemaSetup'),
};
