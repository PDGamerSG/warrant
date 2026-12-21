// Finds the test some words mean, for the agent and for tables that name tests in words.

import { groupOfCase } from './regulation';
import type { TestCase } from './types';

/** Cases that fit an id or plain words such as "moving car, 60 km/h, maximum mass". */
export function matchCases(text: string, cases: readonly TestCase[]): TestCase[] {
  const t = text.toLowerCase();
  // The longest id wins: "n1-stat-mm-20" also contains "stat-mm-20".
  const exact = cases.filter((c) => t.includes(c.id)).sort((a, b) => b.id.length - a.id.length)[0];
  if (exact) return [exact];

  const stationary = /stationary|standing|stopped/.test(t);
  const moving = /moving/.test(t);
  const maxMass = /\b(max|maximum|laden|loaded|gross)\b/.test(t);
  const running = /running|unladen|unloaded|empty|driver only/.test(t);
  const pedestrian = /pedestrian|child|walk/.test(t);
  const bicycle = /bicycle|bike|cycl/.test(t);
  const speeds = (t.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (!stationary && !moving && !maxMass && !running && !pedestrian && !bicycle && speeds.length === 0) return [];

  return cases.filter(
    (c) =>
      (pedestrian === bicycle || groupOfCase(c) === (pedestrian ? 'pedestrian' : 'bicycle')) &&
      (stationary === moving || c.scenario === (stationary ? 'stationary-car' : 'moving-car')) &&
      (maxMass === running || (c.load === 'max-mass') === maxMass) &&
      (speeds.length === 0 || speeds.includes(c.subjectSpeed.nominal)),
  );
}

/** The same, narrowed by what was measured where the words alone fit several. Speeds count within the tolerance of a test. */
export function casesNear(text: string, measured: { load: string; subjectSpeed: number | null }, cases: readonly TestCase[]): TestCase[] {
  const fits = matchCases(text, cases);
  if (fits.length < 2) return fits;
  const speed = measured.subjectSpeed;
  return fits.filter(
    (c) =>
      (measured.load === '' || c.load === measured.load) &&
      (speed === null || (speed >= c.subjectSpeed.nominal - c.subjectSpeed.minus && speed <= c.subjectSpeed.nominal + c.subjectSpeed.plus)),
  );
}
