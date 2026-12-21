// The sample approval in a browser, without Jira: the app's own rule and its own reader, on the
// same data as "Load sample". Nothing is stored and nothing is sent.

import { NO_STORED_EVIDENCE } from '../src/approvals/catalog';
import type { BuildChange } from '../src/engine/revision';
import { SAMPLE_CATALOG } from '../src/sample/aeb-sample';
import { readChange } from '../src/updates/read-change';
import { decideChange, trialView } from '../src/updates/trial';
import { toMapView, segmentFor } from '../src/view/map-view';
import { valueGrid } from '../src/view/value-grid';
import type { CaseState } from '../src/engine/types';

const BRAKE = 'aeb.ttc_brake_s';
const WARN = 'aeb.warn_lead_s';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, props: Record<string, string> = {}, ...children: Array<Node | string>) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};

const decide = (change: BuildChange) => decideChange(SAMPLE_CATALOG, NO_STORED_EVIDENCE, change);
const approved = (key: string) => SAMPLE_CATALOG.baseline.parameters[key] as number;
const changed = (key: string, value: number): Record<string, number> => (value === approved(key) ? {} : { [key]: value });

const COLOUR: Partial<Record<CaseState, string>> = { 'carried-forward': 'yes', 'carried-forward-under-assumption': 'assumed' };
const mark = (state: CaseState, runs: number) => (state === 'carried-forward' ? '✓' : state === 'carried-forward-under-assumption' ? '≈' : `+${runs}`);
const runsText = (n: number) => (n === 0 ? 'No new runs' : `${n} new ${n === 1 ? 'run' : 'runs'}`);

/** Fills one card: the number, a cell for each test, and the runs. */
function card(id: string, change: BuildChange): number {
  const trial = decide(change);
  const { result, view } = trial;
  const { kept, total, runsNeeded } = trialView(trial);
  const box = $(id);
  box.querySelector('.count')!.textContent = String(kept);
  box.querySelector('.of')!.textContent = `of ${total} tests still count`;
  box.querySelector('.runs')!.textContent = runsNeeded === 20 ? 'All 20 runs again' : runsText(runsNeeded);
  box.classList.toggle('none', kept === 0);
  const runs = new Map(result.cases.map((c) => [c.caseId, c.runsNeeded]));
  box.querySelector('.cells')!.replaceChildren(
    ...view.rows.map((r) => {
      const text = `${r.caseLabel}: ${r.stateLabel.toLowerCase()}. ${r.why}`;
      const cell = el('button', { class: `cell ${COLOUR[r.state] ?? 'again'}`, type: 'button', title: text, 'aria-label': text }, mark(r.state, runs.get(r.caseId) ?? 0));
      const say = () => ($('why').textContent = text);
      cell.addEventListener('click', say);
      cell.addEventListener('mouseenter', say);
      cell.addEventListener('focus', say);
      return cell;
    }),
  );
  return kept;
}

const brake = $<HTMLInputElement>('brake');
const warn = $<HTMLInputElement>('warn');

const direction = (value: number, from: number, what: string) =>
  value === from ? `${what} as approved, ${from.toFixed(1)} s before impact` : `${what} ${Number(value.toFixed(2))} s before impact instead of ${from.toFixed(1)} s`;

function sliders() {
  const b = Number(brake.value);
  const w = Number(warn.value);
  $('brake-text').textContent = direction(b, approved(BRAKE), 'The car brakes');
  $('warn-text').textContent = direction(w, approved(WARN), 'The driver is warned');
  const one = card('one', { parameters: changed(BRAKE, b), components: {} });
  const two = card('two', { parameters: changed(WARN, w), components: {} });
  const both = card('both', { parameters: { ...changed(BRAKE, b), ...changed(WARN, w) }, components: {} });
  $('finding').textContent =
    both < Math.min(one, two)
      ? `Alone, ${one} and ${two} tests still count. In one car, ${both === 0 ? 'none does' : `${both} do`}. Each new value was accepted only with the other number unchanged.`
      : both === one && both === two && both === 10
        ? 'Every test still counts, alone and together.'
        : 'Together they cost no more tests than one of them alone.';
  grid(b);
}

const input = decide({ parameters: { [BRAKE]: 1.1 }, components: {} }).input;
const parameter = SAMPLE_CATALOG.parameters.find((p) => p.key === BRAKE)!;
const map = toMapView(input, { key: BRAKE, label: parameter.label, unit: parameter.unit, ...parameter.tryable!, proposed: 1.1 });
const labels = new Map(decide({ parameters: {}, components: {} }).view.rows.map((r) => [r.caseId, r.caseLabel]));

/** A row for each test, a column for each range of values with one answer. */
function grid(value: number) {
  const at = segmentFor(map, value);
  const { rows } = valueGrid(map);
  const head = el('tr', {}, el('th', { scope: 'col' }, 'Braking starts, seconds before impact'));
  for (const s of map.segments) {
    const pick = el('button', { type: 'button', class: s === at ? 'here' : '', 'aria-pressed': String(s === at), 'aria-label': `Brake ${s.label} s before impact` }, s.label);
    pick.addEventListener('click', () => {
      brake.value = String(s.from === s.to ? s.from : Math.round(((s.from + s.to) / 2) * 20) / 20);
      sliders();
    });
    head.append(el('th', { scope: 'col' }, pick));
  }
  const body = rows.map((r) =>
    el('tr', {}, el('th', { scope: 'row' }, labels.get(r.caseId) ?? r.caseId), ...r.cells.map((c, i) => el('td', { class: `${COLOUR[c.state] ?? 'again'}${map.segments[i] === at ? ' here' : ''}`, title: c.stateLabel }, c.mark))),
  );
  const total = el('tr', { class: 'total' }, el('th', { scope: 'row' }, 'New runs'), ...map.segments.map((s) => el('td', s === at ? { class: 'here' } : {}, String(s.runsNeeded))));
  $('grid').replaceChildren(el('thead', {}, head), el('tbody', {}, ...body, total));
}

/** Reads the text the way the app reads a Jira work item. */
function read() {
  const text = $<HTMLTextAreaElement>('request').value;
  const { changes, unclear, warnings } = readChange(text, SAMPLE_CATALOG);
  const out = $('answer');
  if (unclear.length > 0) {
    out.className = 'ask';
    out.replaceChildren(el('strong', {}, 'Which value is meant?'), ...unclear.map((u) => el('p', {}, `${u.label}: ${u.why} “${u.quote.trim()}”`)));
    return;
  }
  if (changes.length === 0) {
    out.className = '';
    out.replaceChildren(el('p', {}, 'This text names no braking value or component of the sample car.'));
    return;
  }
  const pick = (kind: 'parameter' | 'component') => Object.fromEntries(changes.filter((c) => c.kind === kind).map((c) => [c.key, c.to]));
  const view = trialView(decide({ parameters: pick('parameter'), components: pick('component') as Record<string, string> }));
  out.className = 'found';
  out.replaceChildren(
    el('strong', {}, view.headline),
    el('p', {}, `${view.changes.join('; ')}. Read from “${[...new Set(changes.map((c) => c.quote.trim()))].join('” and “')}”.`),
    ...warnings.map((w) => el('p', {}, w)),
  );
}

for (const slider of [brake, warn]) slider.addEventListener('input', sliders);
$('request').addEventListener('input', read);
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-text]')))
  b.addEventListener('click', () => {
    $<HTMLTextAreaElement>('request').value = b.dataset.text!;
    read();
  });
sliders();
read();
