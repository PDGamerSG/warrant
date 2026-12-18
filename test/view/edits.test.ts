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
    expect(parsePreviewRequest({ updateId: 'U-999' })).toEqual({ ok: false, error: 'Unknown update U-999.' });
  });

  it('rejects a parameter the update does not change', () => {
    const r = parsePreviewRequest({ updateId: 'U-102', edits: { 'aeb.max_speed_kph': 80 } });
    expect(r).toEqual({ ok: false, error: 'aeb.max_speed_kph cannot be edited on U-102.' });
  });

  it('rejects a value that is not a number in the allowed range', () => {
    expect(parsePreviewRequest({ updateId: 'U-102', edits: { 'aeb.ttc_brake_s': 'abc' } })).toEqual({
      ok: false,
      error: 'aeb.ttc_brake_s must be a number between 0.6 and 1.8 s.',
    });
    expect(parsePreviewRequest({ updateId: 'U-102', edits: { 'aeb.ttc_brake_s': 7 } }).ok).toBe(false);
  });
});
