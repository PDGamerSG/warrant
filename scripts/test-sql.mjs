// Runs the storage tests against TiDB, the database behind Forge SQL, in a throwaway
// Docker container.
//   npm run test:sql

import { spawnSync } from 'node:child_process';
import { createConnection } from 'node:net';

const IMAGE = 'pingcap/tidb:v8.5.3';
const PORT = 4417;
const docker = (...args) => spawnSync('docker', args, { encoding: 'utf8' });

const started = docker('run', '--rm', '-d', '-p', `127.0.0.1:${PORT}:4000`, IMAGE);
if (started.status !== 0) {
  console.error(started.stderr || 'Docker is not available.');
  process.exit(1);
}
const id = started.stdout.trim();

/** TiDB greets a new connection first, so a byte from it means it is ready. */
const greets = () =>
  new Promise((done) => {
    const socket = createConnection(PORT, '127.0.0.1');
    const finish = (ok) => {
      socket.destroy();
      done(ok);
    };
    socket.once('data', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('close', () => finish(false));
    setTimeout(() => finish(false), 1000);
  });

let code = 1;
try {
  const deadline = Date.now() + 60_000;
  while (!(await greets())) {
    if (Date.now() > deadline) throw new Error('TiDB did not start within a minute.');
    await new Promise((r) => setTimeout(r, 300));
  }
  const run = spawnSync('npx', ['vitest', 'run', 'test/sql'], {
    stdio: 'inherit',
    env: { ...process.env, WARRANT_TEST_DB: `mysql://root@127.0.0.1:${PORT}` },
  });
  code = run.status ?? 1;
} finally {
  docker('stop', '-t', '1', id);
}
process.exit(code);
