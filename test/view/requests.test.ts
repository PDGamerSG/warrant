import { describe, expect, it } from 'vitest';
import { parseConfirmRequest, parseImportRequest, parseResolveRequest, parseSaveRequest } from '../../src/view/requests';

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

describe('import request', () => {
  it('accepts pasted text', () => {
    expect(parseImportRequest({ text: 'case,build\nx,y' })).toEqual({ ok: true, text: 'case,build\nx,y' });
  });

  it('asks for text and bounds its size', () => {
    expect(parseImportRequest({ text: '   ' })).toEqual({ ok: false, error: 'Paste a result row.' });
    expect(parseImportRequest({})).toEqual({ ok: false, error: 'Paste a result row.' });
    expect(parseImportRequest({ text: 'x'.repeat(4001) })).toEqual({ ok: false, error: 'That is too long for one result row.' });
  });
});

describe('resolve request', () => {
  const good = { runId: 'run-SAMPLE-LAB-0101', kind: 'setup-fault', note: '  Soft target shifted before the run.  ' };

  it('accepts a known kind and trims the note', () => {
    expect(parseResolveRequest(good)).toEqual({
      ok: true,
      runId: 'run-SAMPLE-LAB-0101',
      kind: 'setup-fault',
      note: 'Soft target shifted before the run.',
    });
  });

  it('rejects a bad run id, kind or note', () => {
    expect(parseResolveRequest({ ...good, runId: 'sample-run-001' })).toEqual({ ok: false, error: 'Unknown run.' });
    expect(parseResolveRequest({ ...good, kind: 'other' })).toEqual({ ok: false, error: 'Choose what kind of resolution this is.' });
    expect(parseResolveRequest({ ...good, note: 'too short' })).toEqual({
      ok: false,
      error: 'Describe the root cause in at least 10 characters.',
    });
    expect(parseResolveRequest({ ...good, note: 'x'.repeat(1001) })).toEqual({
      ok: false,
      error: 'Keep the note to 1000 characters.',
    });
  });
});
