// The sample approval in a browser, without Jira: the app's own rule and its own reader, on the
// same data as "Load sample". Nothing is stored and nothing is sent.

import { NO_STORED_EVIDENCE } from '../src/approvals/catalog';
import type { BuildChange } from '../src/engine/revision';
import { SAMPLE_CATALOG } from '../src/sample/aeb-sample';
import { readChange } from '../src/updates/read-change';
import { answerFor } from '../src/updates/refusal';
import { decideChange, trialView } from '../src/updates/trial';
import { toMapView, segmentFor } from '../src/view/map-view';
import { valueGrid } from '../src/view/value-grid';
import type { CaseState } from '../src/engine/types';
import { asks, REAL_TESTS } from './real-runs';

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
function card(id: string, change: BuildChange): { kept: number; runs: number } {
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
  return { kept, runs: runsNeeded };
}

const brake = $<HTMLInputElement>('brake');
const warn = $<HTMLInputElement>('warn');

const direction = (value: number, from: number, what: string) =>
  value === from ? `${what} as approved, ${from.toFixed(1)} s before impact` : `${what} ${Number(value.toFixed(2))} s before impact instead of ${from.toFixed(1)} s`;

/** The values the two buttons set, and their words. A slider can choose any other value. */
const LATER = 1.1;
const EARLIER = 2.2;
const stepText = (n: 1 | 2, value: number) => {
  const [text, own, key, team] = n === 1 ? ['Team 1: brake 0.1 s later', LATER, BRAKE, 'Team 1: brake'] as const : ['Team 2: warn 0.2 s earlier', EARLIER, WARN, 'Team 2: warn'] as const;
  return value === own || value === approved(key) ? text : `${team} at ${secondsText(value)} s`;
};

/** Set once somebody tried to close the update; the sentence then follows the sliders. */
let asked = false;

function sliders() {
  const b = Number(brake.value);
  const w = Number(warn.value);
  $('brake-text').textContent = direction(b, approved(BRAKE), 'The car brakes');
  $('warn-text').textContent = direction(w, approved(WARN), 'The driver is warned');
  const [first, second] = [b !== approved(BRAKE), w !== approved(WARN)];
  // The refusal is about a release with both changes. Without one of them it is over.
  if (!first || !second) asked = false;
  const one = card('one', { parameters: changed(BRAKE, b), components: {} }).kept;
  const two = card('two', { parameters: changed(WARN, w), components: {} }).kept;
  const { kept: both, runs } = card('both', { parameters: { ...changed(BRAKE, b), ...changed(WARN, w) }, components: {} });
  $('finding').textContent =
    both < Math.min(one, two)
      ? `Alone, ${one} and ${two} tests still count. In one car, ${both === 0 ? 'none does' : `${both} do`}. Each new value was accepted only with the other number unchanged.`
      : both === one && both === two && both === 10
        ? b === approved(BRAKE) && w === approved(WARN)
          ? 'Nothing has changed yet, so every test still counts.'
          : 'Every test still counts, alone and together.'
        : first !== second
          ? `One change so far: ${both} of 10 tests still count.`
          : 'Together they cost no more tests than one of them alone.';
  $('both-text').textContent = first && second ? 'One release with both changes. No run was ever driven with both.' : first || second ? 'One release. So far only one number has changed.' : 'One release. Nothing has changed yet.';
  const next = !first ? 1 : !second ? 2 : 3;
  for (const [n, done, kept] of [[1, first, one], [2, second, two], [3, asked, both]] as const) {
    const button = $(`step${n}`);
    button.className = done ? (n === 3 ? 'refused' : 'done') : n === next ? 'next' : '';
    if (n !== 3) button.querySelector('span')!.textContent = stepText(n, n === 1 ? b : w);
    const count = button.querySelector('em')!;
    count.className = kept === 0 ? 'none' : '';
    count.replaceChildren(String(kept), el('small', {}, ' of 10'));
  }
  const gate = answerFor({ updateId: 'U-104', supported: both, total: 10, newRunsNeeded: runs, assessment: '', assessmentId: null, assessmentStatus: null, openPoints: [], signed: null });
  $('refusal').hidden = !asked;
  $('said').textContent = gate.allowed ? '' : gate.why;
  grid(b);
  road(b, w);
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
      // The table is new now. The keyboard stays on the same column.
      $('grid').querySelector<HTMLElement>('button.here')?.focus({ preventScroll: true });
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
  const { changes, unclear, warnings, already } = readChange(text, SAMPLE_CATALOG);
  const out = $('answer');
  if (unclear.length > 0) {
    out.className = 'ask';
    out.replaceChildren(el('strong', {}, 'Which value is meant?'), ...unclear.map((u) => el('p', {}, `${u.label}: ${u.why} “${u.quote.trim()}”`)));
    return;
  }
  if (changes.length === 0) {
    out.className = '';
    out.replaceChildren(el('p', {}, already ? `${already.join(' ')} So nothing changes, and every test still counts.` : 'This text names no braking value or component of the sample car.'));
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

// Real runs: when five cars began to brake, and whether Warrant would have asked.
const [LEFT, RIGHT] = [0.5, 1.7]; // seconds before impact shown
const along = (seconds: number) => `${((seconds - LEFT) / (RIGHT - LEFT)) * 100}%`;
const TICKS = [0.6, 0.8, 1, 1.2, 1.4, 1.6];
const every = REAL_TESTS.flatMap((t) => t.brakeStart.map((_, i) => asks(t, i)));

function realCar(car: string) {
  const tests = REAL_TESTS.filter((t) => t.car === car);
  for (const b of Array.from($('cars').children)) b.setAttribute('aria-pressed', String(b.textContent === `Car ${car}`));
  let count = 0;
  const lanes = tests.map((t) => {
    const name = `${t.ahead}, ${t.mph} mph`;
    const lane = el('div', { class: 'dots' }, ...TICKS.map((s) => el('i', { style: `left:${along(s)}` })));
    const taken: Array<{ x: number; level: number }> = [];
    let found = 0;
    [...t.brakeStart.keys()]
      .sort((a, b) => t.brakeStart[a]! - t.brakeStart[b]!)
      .forEach((i) => {
        const x = t.brakeStart[i]!;
        // Runs with nearly the same time stand above and below each other.
        const level = [0, 1, -1, 2, -2].find((l) => !taken.some((o) => o.level === l && Math.abs(o.x - x) < 0.022)) ?? 0;
        taken.push({ x, level });
        const ask = asks(t, i);
        if (ask) found++;
        const text = `${name}: braking began ${x.toFixed(2)} s before impact. ${ask ? 'Warrant asks which software was on the car.' : 'Warrant does not notice.'}`;
        const dot = el('span', { class: ask ? 'dot' : 'dot missed', title: text, style: `left:${along(x)};top:calc(50% + ${level} * (var(--d) + 2px))` });
        for (const e of ['mouseenter', 'click']) dot.addEventListener(e, () => ($('real-why').textContent = text));
        lane.append(dot);
      });
    count += found;
    lane.setAttribute('role', 'img');
    lane.setAttribute('aria-label', `${t.brakeStart.length} runs, braking began ${Math.min(...t.brakeStart).toFixed(2)} to ${Math.max(...t.brakeStart).toFixed(2)} s before impact. Warrant asks in ${found}.`);
    return el('div', { class: 'lane' }, el('span', {}, name), lane);
  });
  const axis = el('div', { class: 'lane', 'aria-hidden': 'true' }, el('span', { class: 'unit' }, 'Braking began, before impact'), el('div', { class: 'axis' }, ...TICKS.map((s) => el('span', { style: `left:${along(s)}` }, `${s.toFixed(1)} s`))));
  $('lanes').replaceChildren(...lanes, axis);
  const times = tests.flatMap((t) => t.brakeStart);
  $('real-said').textContent = `Car ${car}: Warrant asks in ${count} of ${times.length} runs. In ${times.length - count} it does not notice.`;
  $('real-why').textContent = `This car began to brake anywhere from ${Math.min(...times).toFixed(2)} to ${Math.max(...times).toFixed(2)} s before impact, so a difference of 0.1 s says nothing by itself. Warrant puts a run beside two others of the same test. Over all ${every.length} runs of the five cars it asks in ${every.filter(Boolean).length}. That is why it asks and never judges a run.`;
}
$('cars').append(
  ...[...new Set(REAL_TESTS.map((t) => t.car))].map((car) => {
    const b = el('button', { type: 'button' }, `Car ${car}`);
    b.addEventListener('click', () => realCar(car));
    return b;
  }),
);
realCar('D');

// The two numbers on the road. Distance is speed times time, which is what "seconds before impact"
// means. What follows after braking starts is a drawing with a round figure, and no answer uses it.
const SPEED = 40 / 3.6; // m/s, as in the test "Stationary car, 40 km/h"
const BRAKING = 7; // m/s², constant from the first moment
const FROM = 34; // metres of road shown before the standing car
const SHOWN = FROM + 4.6;
const percent = (metres: number) => `${((FROM - metres) / SHOWN) * 100}%`;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const m1 = (metres: number) => metres.toFixed(1);
let frame = 0;

/** Metres to the standing car, `t` seconds after the car came into the picture. */
function gapAt(t: number, brakeAt: number): { gap: number; braking: boolean; done: boolean } {
  const start = (FROM - brakeAt) / SPEED;
  if (t < start) return { gap: FROM - SPEED * t, braking: false, done: false };
  const s = Math.min(t - start, SPEED / BRAKING);
  const gap = brakeAt - (SPEED * s - (BRAKING * s * s) / 2);
  return { gap: Math.max(0, gap), braking: true, done: gap <= 0 || s >= SPEED / BRAKING };
}

const put = (gap: number, braking: boolean, text: string) => {
  const car = $('car');
  car.style.left = percent(gap); // its front; the style moves the car to the left of it
  car.classList.toggle('brakes', braking);
  const now = $('now');
  now.textContent = text;
  // Near the left edge the text would leave the window, so it moves to the right of the front.
  if (text) now.style.right = `${Math.min(0, (parseFloat(percent(gap)) / 100) * $('track').clientWidth - now.offsetWidth - 8)}px`;
};

/** The still picture: both numbers as lines, and the car where the drawing ends. */
function road(b: number, w: number) {
  cancelAnimationFrame(frame);
  const [oldB, oldW] = [approved(BRAKE), approved(WARN)];
  const at = { 'brake-new': b, 'brake-old': oldB, 'warn-new': w, 'warn-old': oldW };
  for (const [id, seconds] of Object.entries(at)) $(id).style.left = percent(seconds * SPEED);
  $('brake-old').hidden = b === oldB;
  $('warn-old').hidden = w === oldW;
  tag('brake-tag', 'Braking', b, oldB);
  tag('warn-tag', 'Warning', w, oldW);
  $('other').style.left = percent(0);
  const stop = Math.max(0, b * SPEED - SPEED ** 2 / 2 / BRAKING);
  Object.assign($('zone').style, { left: percent(b * SPEED), width: `${((b * SPEED - stop) / SHOWN) * 100}%` });
  put(stop, true, '');
  const moved = (what: string, by: number) => (Math.abs(by) < 0.001 ? [] : [`${what} `, el('b', {}, `${m1(Math.abs(by) * SPEED)} m ${by < 0 ? 'later' : 'earlier'}`)]);
  const [braking, warning] = [moved('braking starts', b - oldB), moved('the warning comes', w - oldW)];
  $('moved').replaceChildren(
    ...(braking.length + warning.length === 0
      ? ['This is the approved car. It warns the driver ', el('b', {}, `${oldW.toFixed(1)} s`), ' and brakes ', el('b', {}, `${oldB.toFixed(1)} s`), ' before impact.']
      : ['At 40 km/h, ', ...braking, ...(braking.length && warning.length ? [' and '] : []), ...warning, '.']),
    stop === 0 ? ' This drawing does not stop in time. Only a test run shows what a real car does.' : '',
  );
  $('sum-line').textContent = `${Number(b.toFixed(2))} s before impact is ${m1(b * SPEED)} m away`;
  $('track').setAttribute('aria-label', `A car drives at 40 km/h towards a standing car. It warns the driver ${m1(w * SPEED)} m before it and starts braking ${m1(b * SPEED)} m before it. Approved: ${m1(oldW * SPEED)} m and ${m1(oldB * SPEED)} m.`);
}

/** 2.0 and 1.15, never 2. */
const secondsText = (s: number) => (Math.abs(s * 10 - Math.round(s * 10)) < 0.001 ? s.toFixed(1) : s.toFixed(2));

const MARGIN = 18; // pixels between a text and the edge of the window

/** Starts at its line, or further left where the text would not fit. */
function tag(id: string, what: string, seconds: number, from: number) {
  const box = $(id);
  box.replaceChildren(el('b', {}, `${what} ${secondsText(seconds)} s before impact`), seconds === from ? '' : `, approved ${from.toFixed(1)} s`);
  const width = $('track').clientWidth;
  box.style.left = `${Math.max(MARGIN, Math.min(((FROM - seconds * SPEED) / SHOWN) * width, width - box.offsetWidth - MARGIN))}px`;
}

/** Once, in real time: about four seconds. */
function play() {
  cancelAnimationFrame(frame);
  const [b, w] = [Number(brake.value), Number(warn.value)];
  const began = performance.now();
  const step = (now: number) => {
    const t = Math.max(0, now - began) / 1000;
    const { gap, braking, done } = gapAt(t, b * SPEED);
    const left = gap / SPEED;
    put(gap, braking, braking ? '' : `${left <= w ? 'Warned, ' : ''}${left.toFixed(1)} s`);
    if (!done) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}
addEventListener('resize', () => road(Number(brake.value), Number(warn.value)));

for (const slider of [brake, warn]) {
  slider.addEventListener('input', sliders);
  slider.addEventListener('change', () => calm.matches || play());
}
$('play').addEventListener('click', play);
const press = (slider: HTMLInputElement, value: string) => () => {
  slider.value = value;
  sliders();
  if (!calm.matches) play();
};
$('step1').addEventListener('click', press(brake, String(LATER)));
$('step2').addEventListener('click', press(warn, String(EARLIER)));
$('step3').addEventListener('click', () => {
  // The third button means the release with both changes in it, also before the other two are pressed.
  if (Number(brake.value) === approved(BRAKE)) brake.value = String(LATER);
  if (Number(warn.value) === approved(WARN)) warn.value = String(EARLIER);
  asked = true;
  sliders();
  $('refusal').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
});
$('request').addEventListener('input', read);
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-text]')))
  b.addEventListener('click', () => {
    $<HTMLTextAreaElement>('request').value = b.dataset.text!;
    read();
  });
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-copy]')))
  b.addEventListener('click', async () => {
    const copied = await navigator.clipboard.writeText(b.dataset.copy!).then(() => true, () => false);
    $('copied').textContent = copied ? 'Copied. Paste it into Rovo.' : 'Your browser did not allow copying. Select the text instead.';
  });
// The menu of narrow windows closes after a choice, beside it, and with Escape.
const menu = document.querySelector<HTMLDetailsElement>('.menu')!;
addEventListener('click', (e) => {
  const at = e.target as HTMLElement;
  if (!menu.contains(at) || at.closest('a')) menu.open = false;
});
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !menu.open) return;
  menu.open = false;
  menu.querySelector('summary')!.focus();
});
sliders();
read();
if (calm.matches) $('play').textContent = 'Play';
else {
  // The drawing plays once by itself, when it comes into view.
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    play();
  }, { threshold: 0.6 });
  seen.observe($('track'));
}
