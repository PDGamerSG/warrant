import { describe, expect, it } from 'vitest';
import { parseConfirmRequest, parseSaveRequest } from '../../src/view/requests';

describe('save request', () => {
  it('accepts a valid edit with its base revision', () => {
    expect(parseSaveRequest({ updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': '0.9' } })).toEqual({
      ok: true,
      updateId: 'U-102',
      baseRevision: 2,
      edits: { 'aeb.ttc_brake_s': 0.9 },
    });
  });

  it('rejects a missing or non-integer base revision', () => {
    expect(parseSaveRequest({ updateId: 'U-102', baseRevision: 1.5, edits: { 'aeb.ttc_brake_s': 0.9 } })).toMatchObject({
      ok: false,
    });
    expect(parseSaveRequest({ updateId: 'U-102', edits: { 'aeb.ttc_brake_s': 0.9 } })).toMatchObject({ ok: false });
  });

  it('rejects a save with no edits', () => {
    expect(parseSaveRequest({ updateId: 'U-102', baseRevision: 2, edits: {} })).toEqual({
      ok: false,
      error: 'Change a value before saving a revision.',
    });
  });

  it('applies the same value checks as the preview', () => {
    expect(parseSaveRequest({ updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 9 } })).toMatchObject({
      ok: false,
      error: 'aeb.ttc_brake_s must be a number between 0.3 and 3 s.',
    });
  });
});

describe('confirm request', () => {
  it('accepts known case IDs once each', () => {
    expect(
      parseConfirmRequest({ updateId: 'U-102', revision: 2, caseIds: ['mov-mm-30', 'mov-mm-30', 'stat-ro-60'] }),
    ).toEqual({ ok: true, updateId: 'U-102', revision: 2, caseIds: ['mov-mm-30', 'stat-ro-60'] });
  });

  it('rejects an unknown case', () => {
    expect(parseConfirmRequest({ updateId: 'U-102', revision: 2, caseIds: ['mov-hgv-50'] })).toEqual({
      ok: false,
      error: 'Unknown case mov-hgv-50.',
    });
  });

  it('rejects an empty selection', () => {
    expect(parseConfirmRequest({ updateId: 'U-102', revision: 2, caseIds: [] })).toEqual({
      ok: false,
      error: 'Select at least one case.',
    });
  });

  it('rejects an unknown update', () => {
    expect(parseConfirmRequest({ updateId: 'U-999', revision: 2, caseIds: ['mov-mm-30'] })).toMatchObject({ ok: false });
  });
});
