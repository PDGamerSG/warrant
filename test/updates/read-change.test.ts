import { describe, expect, it } from 'vitest';
import { exampleApproval } from '../../src/approvals/example';
import { checkApproval } from '../../src/approvals/setup';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { readChange } from '../../src/updates/read-change';

const read = (text: string) => readChange(text, SAMPLE_CATALOG);
const found = (text: string) => Object.fromEntries(read(text).changes.map((c) => [c.key, c.to]));

describe('reading a change out of a work item', () => {
  it.each([
    ['from and to', 'Change the brake threshold from 1.2 s to 1.1 s.', { 'aeb.ttc_brake_s': 1.1 }],
    ['only the new value', 'Set brake threshold to 1.1 s', { 'aeb.ttc_brake_s': 1.1 }],
    ['the key with an arrow', 'aeb.ttc_brake_s: 1.2 → 1.1', { 'aeb.ttc_brake_s': 1.1 }],
    ['a typed arrow', 'Warning lead time 2.0 s -> 2.2 s', { 'aeb.warn_lead_s': 2.2 }],
    ['the new value first', 'Brake threshold is 1.1 s instead of 1.2 s', { 'aeb.ttc_brake_s': 1.1 }],
    ['the old value in brackets', 'Brake threshold: 1.1 s (was 1.2 s)', { 'aeb.ttc_brake_s': 1.1 }],
    ['milliseconds', 'TTC threshold goes from 1200 ms to 1100 ms', { 'aeb.ttc_brake_s': 1.1 }],
    ['a decimal comma', 'Brake threshold: 1,2 s to 1,1 s', { 'aeb.ttc_brake_s': 1.1 }],
    ['a table row', '| Brake threshold | 1.2 | 1.1 |', { 'aeb.ttc_brake_s': 1.1 }],
    ['a value before the name', 'We want to use 1.1 s as the brake threshold.', { 'aeb.ttc_brake_s': 1.1 }],
    ['a speed in the same sentence', 'At 60 km/h the brake threshold moves from 1.2 s to 1.1 s', { 'aeb.ttc_brake_s': 1.1 }],
    ['two changes in one sentence', 'Change the brake threshold from 1.2 s to 1.1 s and the warning lead time to 2.2 s', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
    ['a component', 'Braking controller 4.1.0 to 4.2.0', { 'aeb-ctrl': '4.2.0' }],
    ['a component and a value', 'Update the braking controller to v4.2.0.\nSet the maximum active speed to 80 km/h.', { 'aeb-ctrl': '4.2.0', 'aeb.max_speed_kph': 80 }],
  ])('understands %s', (_name, text, expected) => {
    expect(found(text)).toEqual(expected);
    expect(read(text).unclear).toEqual([]);
  });

  it('quotes the sentence it took a value from', () => {
    const r = read('Field feedback from winter tests.\n\nChange the brake threshold from 1.2 s to 1.1 s. Release in March.');
    expect(r.changes).toEqual([
      { kind: 'parameter', key: 'aeb.ttc_brake_s', label: 'Brake threshold', unit: 's', approved: 1.2, to: 1.1, quote: 'Change the brake threshold from 1.2 s to 1.1 s' },
    ]);
  });

  it.each([
    ['a relative change', 'Lower the brake threshold by 0.1 s.', 'The text gives a difference, not the new value. From the approved 1.2 s it would be 1.1 s.'],
    ['several numbers', 'Brake threshold 1.0, 1.1 or 1.15 s', 'The text gives several values.'],
    ['a range', 'Try a brake threshold between 1.0 and 1.15 s', 'The text gives several values.'],
    ['no number', 'The brake threshold should be lower.', 'The text gives no value.'],
    ['a value nobody can try', 'Brake threshold to 9 s', 'Brake threshold must be a number between 0.6 and 1.8 s.'],
    ['two sentences that disagree', 'Set brake threshold to 1.1 s. Set brake threshold to 1.0 s.', 'The text gives several values.'],
  ])('does not guess: %s', (_name, text, why) => {
    const r = read(text);
    expect(r.changes).toEqual([]);
    expect(r.unclear).toMatchObject([{ label: 'Brake threshold', why }]);
  });

  it.each([
    ['a number of something else', 'Brake threshold study, phase 1', 'The text gives no value.'],
    ['a count of something else', 'Brake threshold: check it in 1 car', 'The text gives no value.'],
    ['a change that must not happen', 'Do not change the brake threshold to 1.1 s.', 'The sentence says what should not happen, not the new value.'],
    ['the same, the other way round', 'We cannot use 1.1 s as the brake threshold.', 'The sentence says what should not happen, not the new value.'],
    ['a lower limit', 'The brake threshold must stay above 1.1 s.', 'The text gives a limit or a rough value, not the new value.'],
    ['a limit with a not', 'The brake threshold must not go below 1.1 s.', 'The text gives a limit or a rough value, not the new value.'],
    ['a rough value', 'Brake threshold about 1.1 s', 'The text gives a limit or a rough value, not the new value.'],
    ['a value that is criticised', 'A brake threshold of 1.1 s is too late.', 'The text says that this value is not wanted.'],
    ['a change that was turned down', 'The change of the brake threshold to 1.1 s was rejected.', 'The text says that this value is not wanted.'],
  ])('asks instead of guessing: %s', (_name, text, why) => {
    const r = read(text);
    expect(r.changes).toEqual([]);
    expect(r.unclear).toMatchObject([{ label: 'Brake threshold', why }]);
  });

  it('is not confused by a "not" in another part of the sentence', () => {
    expect(found('So that the car does not brake too early, change the brake threshold from 1.2 s to 1.1 s')).toEqual({ 'aeb.ttc_brake_s': 1.1 });
    expect(found('Do not touch the warning lead time, but set the brake threshold to 1.1 s')).toEqual({ 'aeb.ttc_brake_s': 1.1 });
    expect(read('Do not touch the warning lead time, but set the brake threshold to 1.1 s').unclear).toEqual([]);
    expect(read('The warning lead time stays as it is.')).toMatchObject({ changes: [], unclear: [] });
  });

  it('says so when the text limits the change to some driving, because the answer is for all of it', () => {
    const all = (words: string) => `The text speaks of ${words}. The answer is for a change that always applies.`;
    expect(read('Warn the driver earlier in city traffic\nChange the warning lead time from 2.0 s to 2.2 s.').warnings).toEqual([all('city traffic')]);
    expect(read('Change the brake threshold on motorways to 1.1 s.').warnings).toEqual([all('motorways')]);
    // Only the title and the sentence with the value count: the rest tells the story.
    expect(read('Brake later\nDrivers complained at night.\nBrake threshold to 1.1 s.').warnings).toEqual([]);
  });

  it('warns when the request starts from a value the approved software does not have', () => {
    expect(read('Brake threshold from 1.3 s to 1.1 s')).toMatchObject({
      changes: [{ to: 1.1 }],
      warnings: ['The request says Brake threshold is 1.3 s today. The approved software has 1.2 s.'],
    });
  });

  // Found by a reader who was new to the page: each was answered for the wrong value before.
  it('does not take the lead time of the brakes for that of the warning', () => {
    expect(found('Reduce the braking lead time from 1.2 s to 1.1 s')).toEqual({ 'aeb.ttc_brake_s': 1.1 });
    expect(found('Lead time from 2.0 s to 2.2 s')).toEqual({ 'aeb.warn_lead_s': 2.2 });
    expect(read('AEB lead time 1.1 s')).toMatchObject({ changes: [], unclear: [{ why: 'This fits Brake threshold and Warning lead time.' }] });
    expect(read('Change the lead time from 1.2 s to 1.1 s')).toMatchObject({
      changes: [],
      unclear: [{ label: 'Warning lead time', why: 'The text starts from 1.2 s. That is Brake threshold today; Warning lead time is 2 s.' }],
    });
  });

  it('reads two times to collision in one sentence', () => {
    expect(found('Brake at 1.1 s TTC and warn at 2.2 s TTC')).toEqual({ 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 });
  });

  it('says when a number cannot be the value', () => {
    expect(read('Set brake threshold to -1.1 s').unclear).toMatchObject([{ why: 'The text gives no value that can be read in s.' }]);
    expect(read('Highest active speed to 45 mph').unclear).toMatchObject([{ why: 'The text gives no value that can be read in km/h.' }]);
  });

  it('says when the approved software has the value already', () => {
    expect(read('Set the brake threshold back to 1.2 s')).toMatchObject({ changes: [], unclear: [], already: ['Brake threshold is already 1.2 s.'] });
    expect(read('Set the brake threshold to 1.2 s and the warning lead time to 2.2 s').already).toBeUndefined();
  });

  it('keeps a value that is mentioned again without a number', () => {
    const r = read('Brake threshold to 1.1 s. The brake threshold matters for UN R152 and for U-102, see CS-14.');
    expect(r.changes).toHaveLength(1);
    expect(r.unclear).toEqual([]);
  });

  it('leaves out a value that stays as approved, and finds nothing in other text', () => {
    expect(read('Brake threshold stays 1.2 s')).toEqual({ changes: [], unclear: [], warnings: [], startElsewhere: 0 });
    expect(read('The new navigation map has 1.1 million roads.')).toEqual({ changes: [], unclear: [], warnings: [], startElsewhere: 0 });
  });

  // Two of 10,623 real recall texts were read like this.
  it('takes neither the size of an engine for a version nor the controller of a trailer brake for ours', () => {
    const read = (text: string) => readChange(text, SAMPLE_CATALOG);
    expect(read('Vehicles equipped with a 6.8L engine and an optional trailer brake controller. The trailer brakes may not act.')).toMatchObject({ changes: [], unclear: [] });
    expect(read('Braking controller for the 6.8 litre engine')).toMatchObject({ changes: [] });
    expect(read('The parking brake controller gets version 4.2.0.')).toMatchObject({ changes: [] });
    expect(read('The trailer brake controller stays. Brake controller to 4.2.0.').changes).toMatchObject([{ key: 'aeb-ctrl', to: '4.2.0' }]);
  });

  it('tells the crossing threshold of a van from the other one', () => {
    const checked = checkApproval(exampleApproval(), '2026-12-20');
    if (!checked.ok) throw new Error('the example should pass');
    const van = (text: string) => readChange(text, checked.catalog).changes.map((c) => [c.label, c.to]);
    expect(van('Brake threshold, crossing: 1.0 to 1.1 s')).toEqual([['Brake threshold, crossing', 1.1]]);
    expect(van('Set the brake threshold for crossing targets to 1.1 s')).toEqual([['Brake threshold, crossing', 1.1]]);
    expect(van('Crossing brake threshold from 1.0 s to 1.1 s')).toEqual([['Brake threshold, crossing', 1.1]]);
    expect(readChange('Set the brake threshold to 1.1 s', checked.catalog)).toMatchObject({
      changes: [],
      unclear: [{ label: 'brake threshold', why: 'This fits Brake threshold, cars and Brake threshold, crossing.' }],
    });
  });
});

describe('a name that fits two values', () => {
  const checked = checkApproval(exampleApproval(), '2026-12-19');
  if (!checked.ok) throw new Error('setup');
  const van = (text: string) => readChange(text, checked.catalog);

  it('is settled by a sentence that names one of them with its new value', () => {
    expect(van('Lower the brake threshold\nChange the brake threshold, cars from 1.3 s to 1.2 s.')).toMatchObject({ changes: [{ key: 'aeb.car_ttc_s', to: 1.2 }], unclear: [] });
  });

  it('is asked about once, however often the text says it', () => {
    expect(van('The brake threshold needs a new value.\nThe team will say which brake threshold.').unclear).toHaveLength(1);
  });

  it('stays unclear when it comes with a value of its own, or when nothing settles it', () => {
    expect(van('Set the brake threshold to 1.1 s.\nChange the brake threshold, cars from 1.3 s to 1.2 s.').unclear).toHaveLength(1);
    expect(van('Lower the brake threshold\nWarning lead time 2.4 s.').unclear).toHaveLength(1);
  });
});
