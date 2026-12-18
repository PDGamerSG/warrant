// What every handler needs: storage, Jira as the signed-in user, and a clock.

import { SqlStore } from '../db/sql-store';
import { ForgeJira } from '../jira/forge-jira';
import { SAMPLE_APPROVAL, SAMPLE_BUILDS } from '../sample/aeb-sample';
import { readSchemaStatus } from '../setup/schema';

export function store() {
  return new SqlStore({
    approvalId: SAMPLE_APPROVAL.id,
    baselineBuildId: SAMPLE_BUILDS[0]!.id,
    lineage: SAMPLE_APPROVAL.baselineLineage,
    rxswin: SAMPLE_APPROVAL.rxswin,
  });
}

export function appDeps(accountId: string | undefined) {
  return {
    store: store(),
    jira: new ForgeJira(),
    nowMs: () => Date.now(),
    newId: () => crypto.randomUUID(),
    actor: accountId ?? 'unknown',
  };
}

export async function schemaReady(): Promise<boolean> {
  return (await readSchemaStatus()).state === 'ready';
}
