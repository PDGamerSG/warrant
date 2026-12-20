// Turns what an agent passes in (words, issue keys, "0.9 s") into exact inputs.

import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS, groupOfCase } from '../engine/regulation';
import type { ParameterDef, TestCase, TestGroup } from '../engine/types';

export interface ActionPayload {
  update?: unknown;
  updates?: unknown;
  case?: unknown;
  cases?: unknown;
  confirmationCode?: unknown;
  parameter?: unknown;
  value?: unknown;
  /** A software change in plain words. */
  change?: unknown;
  /** The change in words, as the review card shows it. */
  whatChanges?: unknown;
  approval?: unknown;
  workItem?: unknown;
  /** What Rovo adds when the chat is open beside an issue. */
  context?: { jira?: { issueKey?: unknown } };
}

export const words = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** The issue key the user is looking at, or ''. */
export const contextIssueKey = (p: ActionPayload): string => words(p.context?.jira?.issueKey);

/** A number, or text holding one number with an optional unit, in the unit asked for. NaN otherwise. */
export function numberFrom(v: unknown, unit = ''): number {
  if (typeof v === 'number') return v;
  const match = /^\s*(-?\d+(?:[.,]\d+)?)\s*(ms|milliseconds?|s|sec|seconds?|km\/h|kph)?\s*$/i.exec(typeof v === 'string' ? v : '');
  if (!match) return NaN;
  const n = Number(match[1]!.replace(',', '.'));
  const given = match[2]?.toLowerCase();
  if (!given || !unit) return n;
  if (given.startsWith('m')) return unit === 's' ? Number((n / 1000).toFixed(6)) : NaN;
  return (given.startsWith('k') ? 'km/h' : 's') === unit ? n : NaN;
}

/** "U102", "update 102" and "102" as U-102. An issue key such as KAN-2 is not an update number. */
export function updateNumber(text: string): string | undefined {
  const match = /^\s*(?:update\s*)?(?:u[\s-]*)?(\d{3,5})\s*$/i.exec(text);
  return match ? `U-${match[1]}` : undefined;
}

/** Every update number and work item key in a text, in order. */
export const updateNames = (text: string): string[] =>
  (text.match(/[A-Za-z][A-Za-z0-9_]*-\d+|\bU?\d{3,5}\b/gi) ?? []).map((name) => updateNumber(name) ?? name);

const PARAMETER_WORDS: Array<[key: string, words: RegExp]> = [
  ['aeb.max_speed_kph', /speed|activation/i],
  ['aeb.warn_lead_s', /warn/i],
  ['aeb.ttc_brake_s', /brak|threshold|ttc|time to collision/i],
];

const GROUP_WORDS: Array<[group: TestGroup, words: RegExp]> = [
  ['car', /\bcars?\b/],
  ['pedestrian', /pedestrian|child|crossing/],
  ['bicycle', /bicycl|bike|cyclist|crossing/],
];

type Named = Pick<ParameterDef, 'key' | 'label'> & { influences?: string[] | null };

/** The parameters a key, a label or plain words such as "brake threshold" can mean. */
export function fittingParameters<T extends Named>(text: string, parameters: readonly T[]): T[] {
  const t = text.trim().toLowerCase();
  const exact = parameters.find((p) => p.key.toLowerCase() === t || p.label.toLowerCase() === t);
  if (exact) return [exact];
  const known = PARAMETER_WORDS.find(([key, re]) => re.test(text) && parameters.some((p) => p.key === key));
  if (known) return parameters.filter((p) => p.key === known[0]);
  const groups = GROUP_WORDS.filter(([, re]) => re.test(t)).map(([group]) => group);
  const score = (p: T) => {
    const named = p.label.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && t.includes(w)).length;
    // "Pedestrian threshold" is the one declared for pedestrian tests only.
    const own = ALL_GROUPS.filter((g) => influencesGroup(p.influences, g));
    return named > 0 && own.length < ALL_GROUPS.length && groups.some((g) => own.includes(g)) ? named + 1 : named;
  };
  const scored = parameters.map((p) => ({ p, score: score(p) }));
  const best = Math.max(0, ...scored.map((x) => x.score));
  return best === 0 ? [] : scored.filter((x) => x.score === best).map((x) => x.p);
}

/** The one parameter some words mean. Undefined when none or several fit. */
export function matchParameter(text: string, parameters: readonly Named[]): string | undefined {
  const fits = fittingParameters(text, parameters);
  return fits.length === 1 ? fits[0]!.key : undefined;
}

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
