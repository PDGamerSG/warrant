import { describe, expect, it } from 'vitest';
import { SAMPLE_PARAMETERS } from '../../src/sample/aeb-sample';
import { parseEdits } from '../../src/view/edits';
import { parseReviewRequest } from '../../src/view/requests';

const edits = (raw: unknown) => parseEdits(raw, SAMPLE_PARAMETERS);

describe('values sent by the page', () => {
  it('become numbers', () => {
    expect(edits({ 'aeb.ttc_brake_s': '0.9' })).toEqual({ ok: true, edits: { 'aeb.ttc_brake_s': 0.9 } });
    expect(edits(undefined)).toEqual({ ok: true, edits: {} });
  });

  it('must belong to a value of the approval that can be tried', () => {
    expect(edits({ 'ivi.theme': 'light' })).toEqual({ ok: false, error: 'ivi.theme cannot be edited.' });
    expect(edits({ constructor: 1 })).toEqual({ ok: false, error: 'constructor cannot be edited.' });
  });

  it('must be numbers in the allowed range', () => {
    expect(edits({ 'aeb.ttc_brake_s': 'abc' })).toEqual({ ok: false, error: 'Brake threshold must be a number between 0.6 and 1.8 s.' });
    expect(edits({ 'aeb.ttc_brake_s': 7 }).ok).toBe(false);
  });
});

describe('the update a page asks for', () => {
  it('must look like an update', () => {
    expect(parseReviewRequest({ updateId: 'U-101' })).toEqual({ ok: true, updateId: 'U-101' });
    expect(parseReviewRequest({ updateId: 'update 9' })).toEqual({ ok: false, error: 'Unknown update. Reload the page.' });
  });
});
