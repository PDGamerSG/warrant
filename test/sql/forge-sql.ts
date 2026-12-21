// Stands in for @forge/sql in the storage tests: the same calls, sent to a real TiDB,
// the database behind Forge SQL. Only the HTTP hop to Atlassian is missing.

import { createPool, type Pool } from 'mysql2/promise';

let pool: Pool | null = null;

const DATABASE = 'warrant_test';
/** The most Forge SQL sends back for one query: developer.atlassian.com/platform/forge/limits-sql */
const MOST_BYTES = 4 * 1024 * 1024;

/** Opens a database of its own on the server, always empty. Nothing else on the server is touched. */
export async function connect(url: string): Promise<void> {
  const admin = createPool({ uri: url, connectionLimit: 1 });
  await admin.query(`DROP DATABASE IF EXISTS ${DATABASE}`);
  await admin.query(`CREATE DATABASE ${DATABASE}`);
  await admin.end();
  pool = createPool({ uri: url, database: DATABASE, dateStrings: true, timezone: 'Z', connectionLimit: 8 });
}

export async function disconnect(): Promise<void> {
  await pool?.end();
  pool = null;
}

export async function run(query: string, params: unknown[] = []): Promise<{ rows: unknown }> {
  if (!pool) throw new Error('Not connected to a test database.');
  // Forge refuses undefined parameters, and so does this.
  if (params.some((p) => p === undefined)) throw new Error(`An undefined parameter in: ${query}`);
  const [rows] = await pool.query(query, params);
  if (Buffer.byteLength(JSON.stringify(rows)) > MOST_BYTES) throw new Error(`A response over 4 MiB for: ${query}`);
  return { rows };
}

export const sql = {
  prepare: (query: string) => {
    let bound: unknown[] = [];
    const statement = {
      bindParams: (...params: unknown[]) => {
        bound = params;
        return statement;
      },
      execute: () => run(query, bound),
    };
    return statement;
  },
};
