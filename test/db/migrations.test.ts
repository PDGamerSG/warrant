import { describe, expect, it } from 'vitest';
import { MIGRATIONS, REQUIRED_SCHEMA_VERSION, enqueueAll, schemaStatus } from '../../src/db/migrations';

describe('schema migrations', () => {
  it('have unique, ordered names', () => {
    const names = MIGRATIONS.map(([name]) => name);
    expect(new Set(names).size).toBe(names.length);
    // Numbers only grow. Gaps are tables an earlier version created and nothing used.
    for (const name of names) expect(name).toMatch(/^v\d{3}_/);
    expect([...names].sort()).toEqual(names);
  });

  it('fit into one minute of Forge SQL, which allows 25 schema statements', () => {
    expect(MIGRATIONS.length).toBeLessThanOrEqual(23);
  });

  it('are idempotent DDL, one statement each', () => {
    for (const [name, ddl] of MIGRATIONS) {
      expect(ddl, name).toMatch(/^(CREATE (TABLE|INDEX)|ALTER TABLE \w+ ADD COLUMN) IF NOT EXISTS /);
      expect(ddl.trim().endsWith(';'), name).toBe(false);
      expect(ddl.includes(';'), name).toBe(false);
    }
  });

  it('never use AUTO_INCREMENT keys', () => {
    for (const [, ddl] of MIGRATIONS) expect(ddl).not.toMatch(/AUTO_INCREMENT/i);
  });

  it('require the last migration as the schema version', () => {
    expect(REQUIRED_SCHEMA_VERSION).toBe(MIGRATIONS[MIGRATIONS.length - 1]?.[0]);
  });

  it('enqueue every migration in order', () => {
    const seen: string[] = [];
    const runner = {
      enqueue(name: string, _ddl: string) {
        seen.push(name);
        return runner;
      },
    };
    enqueueAll(runner);
    expect(seen).toEqual(MIGRATIONS.map(([name]) => name));
  });
});

describe('schema status', () => {
  const all = MIGRATIONS.map(([name]) => name);

  it('is ready when every migration is applied', () => {
    expect(schemaStatus(all)).toEqual({ state: 'ready', applied: all.length, required: all.length, missing: [] });
  });

  it('is pending and names what is missing otherwise', () => {
    const status = schemaStatus(all.slice(0, 3));
    expect(status.state).toBe('pending');
    expect(status.applied).toBe(3);
    expect(status.missing).toEqual(all.slice(3));
  });

  it('ignores applied names it does not know', () => {
    expect(schemaStatus([...all, 'v999_future']).state).toBe('ready');
  });
});

describe('issue operation table', () => {
  it('keeps one operation per subject, so an issue is never created twice for it', () => {
    const ddl = MIGRATIONS.find(([name]) => name === 'v017_create_issue_operation')?.[1] ?? '';
    expect(ddl).toMatch(/UNIQUE KEY \w+ \(subject\)/);
  });
});
