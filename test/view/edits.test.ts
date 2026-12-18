import { describe, expect, it } from 'vitest';
import { parsePreviewRequest } from '../../src/view/edits';

describe('preview request validation', () => {
  it('accepts a known update with a numeric brake threshold', () => {
    expect(parsePreviewRequest({ updateId: 'U-102', edits: { 'aeb.ttc_brake_s': '0.9' } })).toEqual({
      ok: true,
      updateId: 'U-102',
      edits: { 'aeb.ttc_brake_s': 0.9 },
    });
  });

  it('accepts a request with no edits', () => {
    expect(parsePreviewRequest({ updateId: 'U-101' })).toEqual({ ok: true, updateId: 'U-101', edits: {} });
  });

  it('rejects an unknown update', () => {
    expect(parsePreviewRequest({ updateId: 'update 9' })).toEqual({ ok: false, error: 'Unknown update. Reload the page.' });
  });

  it('rejects a parameter that cannot be edited', () => {
    const r = parsePreviewRequest({ updateId: 'U-102', edits: { 'ivi.theme': 'light' } });
    expect(r).toEqual({ ok: false, error: 'ivi.theme cannot be edited.' });
  });

  it('rejects a value that is not a number in the allowed range', () => {
    expect(parsePreviewRequest({ updateId: 'U-102', edits: { 'aeb.ttc_brake_s': 'abc' } })).toEqual({
      ok: false,
      error: 'Brake threshold must be a number between 0.6 and 1.8 s.',
    });
    expect(parsePreviewRequest({ updateId: 'U-102', edits: { 'aeb.ttc_brake_s': 7 } }).ok).toBe(false);
  });
});
