// Schema setup on Forge: the lifecycle trigger (and the Retry button) push an
// event to a queue; the consumer applies the migrations with retry.

import { Queue } from '@forge/events';
import { migrationRunner } from '@forge/sql';
import { enqueueAll, schemaStatus, type SchemaStatus } from '../db/migrations';
import { retryUntil } from './retry';

const SCHEMA_QUEUE = 'warrant-schema-queue';

export async function requestSchemaSetup(reason: string): Promise<void> {
  const queue = new Queue({ key: SCHEMA_QUEUE });
  // One migration run at a time per installation.
  await queue.push({ body: { reason }, concurrency: { key: 'schema', limit: 1 } });
}

/** Lifecycle trigger handler for avi:forge:installed:app and avi:forge:upgraded:app. */
export async function onAppLifecycle(): Promise<void> {
  await requestSchemaSetup('lifecycle');
}

/** Queue consumer: applies every pending migration, retrying transient DDL rate-limit errors. */
export async function runSchemaMigrations(): Promise<void> {
  const applied = await retryUntil(() => enqueueAll(migrationRunner).run(), { timeoutMs: 60_000, delayMs: 2_000 });
  console.log('Warrant schema migrations applied:', applied);
}

export interface SchemaReport extends SchemaStatus {
  error?: string;
}

export async function readSchemaStatus(): Promise<SchemaReport> {
  try {
    const versions = await migrationRunner.list();
    return schemaStatus(versions.map((v) => v.name));
  } catch (error) {
    // Before the first migration the bookkeeping table may not exist yet.
    const status = schemaStatus([]);
    return { ...status, error: error instanceof Error ? error.message : String(error) };
  }
}
