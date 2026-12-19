// What every handler needs: storage, Jira as the signed-in user, and a clock.

import { SqlStore } from '../db/sql-store';
import { ForgeJira } from '../jira/forge-jira';
import { readSchemaStatus } from '../setup/schema';

export function appDeps(accountId: string | undefined) {
  return {
    store: new SqlStore(),
    jira: new ForgeJira(),
    nowMs: () => Date.now(),
    newId: () => crypto.randomUUID(),
    actor: accountId ?? 'unknown',
  };
}

export async function schemaReady(): Promise<boolean> {
  return (await readSchemaStatus()).state === 'ready';
}
