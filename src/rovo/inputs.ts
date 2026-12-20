// Turns what an agent passes in (words, issue keys, "0.9 s") into exact inputs.

import { groupOfCase } from '../engine/regulation';
import type { ParameterDef, TestCase } from '../engine/types';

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
  approval?: unknown;
  workItem?: unknown;
  /** What Rovo adds when the chat is open beside an issue. */
  context?: { jira?: { issueKey?: unknown } };
}

export const words = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** The issue key the user is looking at, or ''. */
export const contextIssueKey = (p: ActionPayload): string => words(p.context?.jira?.issueKey);

/** A number, or text holding one number with an optional unit. NaN otherwise. */
export function numberFrom(v: unknown): number {
  if (typeof v === 'number') return v;
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*(?:s|sec|seconds?|km\/h|kph)?\s*$/i.exec(typeof v === 'string' ? v : '');
  return match ? Number(match[1]) : NaN;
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

/** The parameter a key, its label or plain words such as "brake threshold" mean. Undefined when several fit. */
export function matchParameter(text: string, parameters: ReadonlyArray<Pick<ParameterDef, 'key' | 'label'>>): string | undefined {
  const t = text.trim().toLowerCase();
  const exact = parameters.find((p) => p.key.toLowerCase() === t || p.label.toLowerCase() === t);
  if (exact) return exact.key;
  const known = PARAMETER_WORDS.find(([key, re]) => re.test(text) && parameters.some((p) => p.key === key));
  if (known) return known[0];
  const score = (label: string) => label.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && t.includes(w)).length;
  const ranked = parameters.map((p) => ({ key: p.key, score: score(p.label) })).sort((a, b) => b.score - a.score);
  const [best, next] = ranked;
  return best && best.score > 0 && best.score !== next?.score ? best.key : undefined;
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
  const running = /running|unladen|unloaded|empty/.test(t);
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
