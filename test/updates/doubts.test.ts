// A value stands only when nothing else in the request speaks against it.

import { describe, expect, it } from 'vitest';
import { exampleApproval } from '../../src/approvals/example';
import { checkApproval } from '../../src/approvals/setup';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { readChange, readWithComments } from '../../src/updates/read-change';

const read = (text: string, ...comments: string[]) => {
  const [summary = '', ...rest] = text.split('\n');
  return readWithComments({ summary, text: rest.join('\n'), comments }, SAMPLE_CATALOG);
};
const found = (text: string, ...comments: string[]) => Object.fromEntries(read(text, ...comments).changes.map((c) => [c.key, c.to]));
const asked = (text: string, ...comments: string[]) => read(text, ...comments).unclear.map((u) => `${u.label}: ${u.why}`);

describe('plain words for a value', () => {
  it.each([
    ['AEB should work up to 80 km/h.', { 'aeb.max_speed_kph': 80 }],
    ['Emergency braking has to be active up to 100 km/h instead of 60 km/h.', { 'aeb.max_speed_kph': 100 }],
    ['Raise the speed limit for emergency braking from 60 to 90 km/h.', { 'aeb.max_speed_kph': 90 }],
    ['Enable emergency braking up to 25 m/s.', { 'aeb.max_speed_kph': 90 }],
    ['Emergency braking has to work up to 50 mph, so 80 km/h.', { 'aeb.max_speed_kph': 80 }],
    ['Automatic braking begins 1.4 s before a collision (was 1.2).', { 'aeb.ttc_brake_s': 1.4 }],
    ['The warning comes 2.4 s before a collision (was 2.0).', { 'aeb.warn_lead_s': 2.4 }],
    ['brk treshold 1.2 -> 1.3', { 'aeb.ttc_brake_s': 1.3 }],
    ['The brake threshold goes up to 1.5 s.', { 'aeb.ttc_brake_s': 1.5 }],
    ['We deliver release 4.3.0 of the braking controller (component aeb-ctrl) in place of 4.1.0.', { 'aeb-ctrl': '4.3.0' }],
    ['AEB max speed 60 -> 80', { 'aeb.max_speed_kph': 80 }],
    ['AEB should trigger 1.3 s before impact.', { 'aeb.ttc_brake_s': 1.3 }],
    ['Brake trigger time: 1.3 s', { 'aeb.ttc_brake_s': 1.3 }],
    ['Trigger the brakes at 1.3 s TTC instead of 1.2 s.', { 'aeb.ttc_brake_s': 1.3 }],
    ['FCW timing from 2.0 s to 2.2 s', { 'aeb.warn_lead_s': 2.2 }],
    ['Bump the brake controller to 4.2.0', { 'aeb-ctrl': '4.2.0' }],
    ['TTC threshold from 1,200 ms to 1,100 ms', { 'aeb.ttc_brake_s': 1.1 }],
    ["Don't forget to change the brake threshold to 1.1 s.", { 'aeb.ttc_brake_s': 1.1 }],
    ['AEB off above 70 km/h instead of 60 km/h', { 'aeb.max_speed_kph': 70 }],
    ['The car should start braking 1.3 s before the crash.', { 'aeb.ttc_brake_s': 1.3 }],
    ['The driver should be warned 2.4 s before impact.', { 'aeb.warn_lead_s': 2.4 }],
    ['Drivers should get the collision warning 2.5 seconds before impact, not 2.0 as today.', { 'aeb.warn_lead_s': 2.5 }],
    ['The driver should be warned three seconds before impact instead of two seconds.', { 'aeb.warn_lead_s': 3 }],
    ['The highest speed at which AEB is active has to be 25 m/s, up from 16.7 m/s.', { 'aeb.max_speed_kph': 90 }],
    ['Emergency braking must be active up to and including 110 km/h.', { 'aeb.max_speed_kph': 110 }],
    ['Please use braking ctrl 4.2.0', { 'aeb-ctrl': '4.2.0' }],
    ['Both in one step: controller to 4.2.0 and brake threshold down to 1,1 s', { 'aeb-ctrl': '4.2.0', 'aeb.ttc_brake_s': 1.1 }],
    ['aeb-ctrl bump\n4.1.0 -> 4.1.3 pls', { 'aeb-ctrl': '4.1.3' }],
    ['Change request form\nAffected item: highest active speed\nCurrent value: 60 km/h\nRequested value: 120 km/h', { 'aeb.max_speed_kph': 120 }],
    ['pls change warnig lead tiem to 1.9 s, was 2.0', { 'aeb.warn_lead_s': 1.9 }],
    ['Change the maximal speed of the emergency brake from 60 on 65 km/h.', { 'aeb.max_speed_kph': 65 }],
    ['(a) warning: 2.4 s before impact instead of 2.0', { 'aeb.warn_lead_s': 2.4 }],
    // The name in the title, the value below it, told apart by the approved one.
    ['Brake threshold too high\nPlease reduce it from 1.2 s to 1.1 s.', { 'aeb.ttc_brake_s': 1.1 }],
    ['1) Brake threshold to 1.1 s\n2) Warning lead time to 2.2 s', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
  ])('%s', (text, expected) => {
    expect(found(text)).toEqual(expected);
    expect(asked(text)).toEqual([]);
  });

  it('are left alone where they are about something else', () => {
    for (const text of ['Warn the driver when a door is open for 2 s.', 'The warning starts 1.5 s after the belt is released.', 'Track day: AEB was tested up to 80 km/h.']) {
      expect(found(text)).toEqual({});
    }
    expect(asked('Warn the driver when a door is open for 2 s.')).toEqual([]);
  });

  it('do not take a reported time for the new value', () => {
    expect(found('AEB brakes at 1.4 s before impact although the brake threshold is 1.2 s.')).toEqual({});
  });

  it('are not passed over where the text only comes close', () => {
    expect(asked('AEB drops out on the ring road. Please go to 80 km/h.')).toEqual(['Highest active speed: The text does not name it, but speaks of 80 km/h.']);
    expect(asked('Please change the AEB time to 1.7 s.')).toEqual(['Brake threshold: The text does not name it, but speaks of 1.7 s.', 'Warning lead time: The text does not name it, but speaks of 1.7 s.']);
    expect(asked('AEB test on 3 March: stopped from 50 km/h, 0.4 m left.')).toEqual([]);
  });

  it('ask which one is meant where an approval has two', () => {
    const checked = checkApproval(exampleApproval(), '2026-12-20');
    if (!checked.ok) throw new Error('setup');
    expect(readChange('Emergency braking should start 1.1 s before impact.', checked.catalog)).toMatchObject({
      changes: [],
      unclear: [{ why: 'This fits Brake threshold, cars and Brake threshold, crossing.' }],
    });
  });
});

describe('a wish without the new value', () => {
  it('gets the value it would lead to as a question, never as an answer', () => {
    const why = (x: string) => [`Brake threshold: The text gives a difference, not the new value. From the approved 1.2 s it would be ${x} s.`];
    expect(asked('Please let emergency braking start 0.1 s later than today.')).toEqual(why('1.1'));
    expect(asked('Emergency braking has to start 80 ms earlier than now.')).toEqual(why('1.28'));
    expect(asked('Lower the brake threshold by 0.1 s.')).toEqual(why('1.1'));
    expect(asked('Increase the warning lead time by 10 % compared to the approved 2.0 s.')).toEqual(['Warning lead time: The text gives a difference, not the new value. From the approved 2 s it would be 2.2 s.']);
    expect(asked('Shorten the warning lead time by 10 %.')).toEqual(['Warning lead time: The text gives a difference, not the new value. From the approved 2 s it would be 1.8 s.']);
  });

  it('is asked about when it only says earlier or later, or that the value is open', () => {
    expect(asked('AEB is too nervous\nPlease make it brake later.')).toEqual(['Brake threshold: The text gives no value.']);
    expect(asked('Warning lead time | 2.0 s | tbd')).toEqual(['Warning lead time: The text says that the value is still open.']);
  });
});

describe('a value is asked about', () => {
  const VALUE = 'Brake threshold to 1.1 s.';
  it.each([
    ['when it depends on something', 'Media app 9.1.0 if the audio bug is gone', 'Media app: The text makes it depend on something.'],
    ['when it is only a question', 'Brake threshold to 1.1 s?', 'Brake threshold: The text only asks about it.'],
    ['when the next sentence takes it back', 'The supplier put aeb-ctrl 4.2.0 into the drop. Do NOT take that one.', 'Braking controller: The text says that it should not be used.'],
    ['when it was only for a test', `${VALUE} That was only for the track day.\nMain has to stay at the approved values.`, 'Brake threshold: The text says that the approved values stay.'],
    ['when a later line speaks of another one', 'I suggest a brake threshold of 1.35 s.\n> That is more than we need. 1.25 is enough.', 'Brake threshold: The text also speaks of 1.25 s.'],
    ['when title and text disagree', 'Highest active speed to 80 km/h\nRaise the speed limit for emergency braking from 60 to 90 km/h.', 'Highest active speed: The text gives several values.'],
    ['when it is what the value was', 'In the last model year the brake threshold was 1.1 s.', 'Brake threshold: The sentence says what it was, not the new value.'],
    ['when it may only describe what happens', 'In my car the warning comes 1.5 s before impact.', 'Warning lead time: The text may only describe what the car does today.'],
    ['when it is about another car', 'The brake threshold of the predecessor is 1.1 s.', 'Brake threshold: The sentence is about another vehicle.'],
    ['when it is only an idea', 'Maybe we could try a brake threshold of 1.1 s.', 'Brake threshold: The text only considers it.'],
    ['when there are two for two situations', 'Brake threshold: 1.1 s on wet roads, 1.2 s on dry ones.', 'Brake threshold: The text gives several values.'],
    ['when it is a range', 'Brake threshold 1.0 \u2013 1.2 s', 'Brake threshold: The text gives several values.'],
    ['when it is a difference with a sign', 'Warning lead time: +1 s', 'Warning lead time: The text gives a difference, not the new value. From the approved 2 s it would be 3 s.'],
    ['when the next sentence refuses it', 'Brake threshold: somebody asked for 1.5 s. Rejected.', 'Brake threshold: The text says that this value is not wanted.'],
    ['when the approved one is kept', 'We go to 100 km/h highest active speed, they say. Please leave it at 60.', 'Highest active speed: The text also speaks of 60 km/h.'],
    ['when nobody was for it', 'Kai suggested warning lead time 2.0 -> 1.9 s, nobody else was for it, skip', 'Warning lead time: The text says that this value is not wanted.'],
    ['when nothing is to change', 'Warning lead time 2.4 s.\nJust for your info, nothing to do on our side.', 'Warning lead time: The text says that nothing changes.'],
    ['when it is a list to try', 'Simulate the highest active speed with 60 / 80 / 100 km/h.', 'Highest active speed: The text gives several values.'],
    ['when it is for a van', 'For the van the brake threshold goes to 1.5 s.', 'Brake threshold: The sentence is about another vehicle.'],
    ['when it comes along unwanted', 'The new version sets the brake threshold to 1.5 s. We do not want that.', 'Brake threshold: The text says that it should not be used.'],
    ['when it is what a file or a log says', 'The audit found that the brake threshold in the parameter file is 1.25 s but the approved value is 1.2 s.', 'Brake threshold: The text may only describe what the car does today.'],
    ['when it is to be tested', 'Please test the brake threshold with 1.0 s on the track next week.', 'Brake threshold: The text asks for a test, not for a change.'],
    ['when it is a line of a test order', 'Test order 118\nVariants to drive:\n- brake threshold: 1.0 s', 'Brake threshold: The text asks for a test, not for a change.'],
    ['when the next sentence makes a condition', 'Highest active speed to 80 km/h. But only if the radar team agrees.', 'Highest active speed: The text makes it depend on something.'],
    ['when it is not to be done yet', `${VALUE} Please do not implement it yet.`, 'Brake threshold: The text says that it should not be used.'],
    ['when its status is open', '| warning lead time | 2.4 s | pending |', 'Warning lead time: The text says that the value is still open.'],
    ['when it is a default of the supplier', 'Release notes 4.2.0\n- default brake threshold now 1.0 s (was 1.2 s)', 'Brake threshold: The text speaks of a default, not of the value for this vehicle.'],
    ['when it goes against the aim', 'Car should brake earlier\nLower the brake threshold from 1.2 s to 1.0 s.', 'Brake threshold: The text wants it earlier, but 1 s is later than the approved 1.2 s.'],
    ['when it goes against a complaint', 'The car brakes too early in traffic.\nRaise the brake threshold to 1.3 s.', 'Brake threshold: The text wants it later, but 1.3 s is earlier than the approved 1.2 s.'],
  ])('%s', (_name, text, why) => {
    expect(read(text).changes).toEqual([]);
    expect(asked(text)).toEqual([why]);
  });

  it('but not because of words about something else', () => {
    const same = [
      `Brake later\n${VALUE} If drivers complain, support answers them.`,
      `${VALUE} Do not touch the warning.`,
      `${VALUE} In earlier tests the car stopped 0.4 m before the target.`,
      `${VALUE} We drove at 40, 50 and 60 km/h, 1.9 s after the start.`,
      `After the winter tests we change the brake threshold to 1.1 s.`,
      `As agreed in the review on 12 November, the brake threshold will be 1.1 s from build 4711 on.`,
      `Could you please set the brake threshold to 1.1 s?`,
    ];
    for (const text of same) expect([found(text), asked(text)]).toEqual([{ 'aeb.ttc_brake_s': 1.1 }, []]);
  });
});

describe('a comment puts a value in doubt', () => {
  const SPEED = 'Raise the highest active speed to 100 km/h.';
  it.each([
    ['another number', ['Discs get too hot. Max. 90 please.'], 'A later comment speaks of 90 km/h.'],
    ['a correction', ['Sorry, typo. It should be 95 km/h, not 100 km/h.'], 'A later comment speaks of 95 km/h.'],
    ['it is not needed any more', ["We don't need this any more, I'll close the ticket."], 'A later comment puts it in doubt.'],
    ['it is said to be wrong', ['100 is not ok for us.'], 'A later comment puts it in doubt.'],
    ['its unit is in question', ['100 mph or 100 km/h?'], 'A later comment puts it in doubt.'],
    ['it is still to be decided', ["Let's decide this in the meeting."], 'A later comment puts it in doubt.'],
    ['two were mixed up', ['Oops, yes. It is 70, and 100 for the other one.'], 'A later comment speaks of 70 km/h.'],
    ['somebody objects', ["We can't agree to 100 at the moment."], 'A later comment puts it in doubt.'],
    ['it moved elsewhere', ['The speed is now in ADAS-5127 and will be handled there.'], 'A later comment puts it in doubt.'],
  ])('%s', (_name, comments, why) => {
    expect(found(SPEED, ...comments)).toEqual({});
    expect(asked(SPEED, ...comments)).toEqual([`Highest active speed: ${why}`]);
  });

  it('only for the value it is about', () => {
    const both = 'Two changes\nBrake threshold to 1.4 s.\nMedia app to 9.2.1.';
    expect(found('Two changes\nBrake threshold to 1.4 s.\nMedia app to 9.2.1.', 'Take the media app out, 9.2.1 has a problem.')).toEqual({ 'aeb.ttc_brake_s': 1.4 });
    expect(found('Media app to 9.3.0.\nThe drop also has aeb-ctrl 4.2.0. Do NOT take that one.')).toEqual({ 'ivi-app': '9.3.0' });
    expect(found(both, 'Please take the media app out of this ticket. The brake value is still needed.')).toEqual({ 'aeb.ttc_brake_s': 1.4 });
  });

  it('until a later one confirms it', () => {
    expect(found(SPEED, 'Max. 90 please.', 'Solved with new discs: highest active speed to 100 km/h as written.')).toEqual({ 'aeb.max_speed_kph': 100 });
  });

  it('or says that it is right after all', () => {
    expect(found('Brake threshold to 1.35 s.', 'Why not 1.4?', 'Because at 1.4 we had false brakings.', 'OK, convinced. 1.35 it is.')).toEqual({ 'aeb.ttc_brake_s': 1.35 });
    expect(found('Media app: 9.3.1', 'Is it 9.3.0 or 9.3.1?', '9.3.1, as written above. 9.3.0 has the wrong icons.')).toEqual({ 'ivi-app': '9.3.1' });
    expect(found('Brake threshold to 1.35 s.', 'Not 1.35 please, 1.3 it is.')).toEqual({});
  });

  it('for the item it is about, not for another one with a number of its own', () => {
    const versions = 'Versions\nmedia app -> 9.2.1\nbraking controller -> 4.1.4';
    expect(found(versions, '9.2.1 was pulled back. Please take 9.2.2 instead.')).toEqual({ 'aeb-ctrl': '4.1.4' });
  });

  it('and other talk does not', () => {
    expect(found(SPEED, 'Ghost targets in 3 of 50 runs are fixed.', 'Is this for all markets?', 'Yes, 100 everywhere. Done by 14 November.')).toEqual({ 'aeb.max_speed_kph': 100 });
  });
});

describe('short, ordinary sentences that were read wrongly before', () => {
  it.each([
    ['Set the brake threshold to 1.1 s. Set the warning to 2.2 s.', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
    ['Brake threshold 1.1 s; warning 2.2 s', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
    ['Change the brake threshold to 1.1 s and the warning to 2.2 s.', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
    ['Brake threshold: 1.1 s\nWarning: 2.2 s', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
    ['Set the brake threshold to 1.1 s. The driver alert goes to 2.2 s.', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
    ['Set the warning lead time to 2.2 s and the braking to 1.1 s.', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 }],
    ['Brake threshold to 1.1 s. The seat belt warning to 2.5 s is another ticket.', { 'aeb.ttc_brake_s': 1.1 }],
    ['Set the TTC of the forward collision warning to 1.7 s.', { 'aeb.warn_lead_s': 1.7 }],
  ])('%s', (text, expected) => {
    expect(found(text)).toEqual(expected);
    expect(asked(text)).toEqual([]);
  });

  it('asks about a number that belongs to a value nobody named', () => {
    expect(asked('Set the brake threshold to 1.1 s. Raise the speed to 80 km/h as well.')).toEqual(['Highest active speed: The text does not name it, but speaks of 80 km/h.']);
    expect(asked('Brake threshold to 1.1 s.\nAnd let the warning lamp come on 2.3 s ahead.')).toEqual(['Warning lead time: The text does not name it, but speaks of 2.3 s.']);
  });

  it.each([
    ['Brake threshold is 1.1 s in the field. It should be 1.2 s.'],
    ['Set brake threshold to 1.1 s above 40 km/h.'],
    ['Set the brake threshold to 1.1 s for pedestrians only.'],
    ['Simulation with brake threshold 1.0 s'],
    ['Study: brake threshold 1.0 s'],
    ['Please analyse the brake threshold at 1.0 s.'],
  ])('takes no value from: %s', (text) => {
    expect(found(text)).toEqual({});
    expect(read(text).unclear).toHaveLength(1);
  });
});
