// Change requests written from the list of values alone, without sight of the reader, each with
// the answer a careful person would give. docs/reading.md has the results of the first runs.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { readWithComments } from '../../src/updates/read-change';

interface Request {
  id: string;
  summary: string;
  description: string;
  comments: string[];
  /** What is clearly asked for. */
  changes: Record<string, number | string>;
  /** What a careful reader would ask back about. */
  ask: string[];
}

const items = [...SAMPLE_CATALOG.parameters, ...SAMPLE_CATALOG.components];
const keyOf = (label: string) => items.find((d) => d.label === label)?.key;

/** Compares what was read with the right answer, request by request. */
export function score(requests: readonly Request[]) {
  const wrong: string[] = [];
  const silent: string[] = [];
  const askedForNothing: string[] = [];
  const askedThoughClear: string[] = [];
  for (const r of requests) {
    const { changes, unclear } = readWithComments({ summary: r.summary, text: r.description, comments: r.comments }, SAMPLE_CATALOG);
    const read = new Map(changes.map((c) => [c.key, c.to]));
    const asked = new Set(unclear.map((u) => keyOf(u.label) ?? u.label));
    for (const [key, to] of read) if (r.changes[key] !== to) wrong.push(`${r.id} ${key} ${to}`);
    for (const key of [...Object.keys(r.changes), ...r.ask]) if (!read.has(key) && !asked.has(key)) silent.push(`${r.id} ${key}`);
    for (const key of asked) {
      if (key in r.changes) askedThoughClear.push(`${r.id} ${key}`);
      else if (!r.ask.includes(key)) askedForNothing.push(`${r.id} ${key}`);
    }
  }
  const off = new Set([...wrong, ...silent, ...askedForNothing, ...askedThoughClear].map((x) => x.split(' ')[0]));
  return { requests: requests.length, right: requests.length - off.size, wrong, silent, askedForNothing, askedThoughClear };
}

const set = (n: number) => JSON.parse(readFileSync(new URL(`requests/set-${n}.json`, import.meta.url), 'utf8')) as Request[];

describe('change requests as people write them', () => {
  it('set 1: no wrong value, and nothing passed over in silence', () => {
    const result = score(set(1));
    expect(result).toMatchObject({ requests: 60, wrong: [], silent: [] });
    expect(result.right).toBeGreaterThanOrEqual(42);
  });

  it('set 2: the same', () => {
    const result = score(set(2));
    expect(result).toMatchObject({ requests: 80, wrong: [], silent: [] });
    expect(result.right).toBeGreaterThanOrEqual(50);
  });

  it('set 3: the same', () => {
    const result = score(set(3));
    expect(result).toMatchObject({ requests: 100, wrong: [], silent: [] });
    expect(result.right).toBeGreaterThanOrEqual(60);
  });

  it('set 4: the same', () => {
    const result = score(set(4));
    expect(result).toMatchObject({ requests: 100, wrong: [] });
    // "Our 60 km/h looks bad. Please raise it to a competitive level": nothing in it says braking.
    expect(result.silent).toEqual(['d059 aeb.max_speed_kph']);
    expect(result.right).toBeGreaterThanOrEqual(75);
  });
});
