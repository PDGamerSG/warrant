// SqlStore and the migrations on a real, empty TiDB. Needs WARRANT_TEST_DB, such as
// mysql://root@127.0.0.1:4000; `npm run test:sql` starts one in Docker.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/sql', async () => ({ sql: (await import('./forge-sql')).sql }));

import { SqlStore } from '../../src/db/sql-store';
import { MIGRATIONS } from '../../src/db/migrations';
import { storeContract } from './contract';
import { connect, disconnect, run } from './forge-sql';

const url = process.env.WARRANT_TEST_DB;

describe.skipIf(!url)('on TiDB', () => {
  beforeAll(() => connect(url!), 60_000);
  afterAll(disconnect);

  it('every migration runs on an empty database, and again without harm', async () => {
    for (const round of [1, 2]) {
      for (const [name, ddl] of MIGRATIONS) await expect(run(ddl), `${name}, round ${round}`).resolves.toBeDefined();
    }
    const { rows } = await run('SHOW TABLES');
    expect(rows as unknown[]).toHaveLength(MIGRATIONS.filter(([, ddl]) => ddl.startsWith('CREATE TABLE')).length);
  }, 120_000);

  storeContract('SqlStore', () => new SqlStore());
});
