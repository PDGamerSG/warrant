import { describe, expect, it } from 'vitest';
import { parseAssessmentRequest, parseConfirmRequest, parseImportRequest, parseResolveRequest, parseSaveRequest } from '../../src/view/requests';

describe('save request', () => {
  it('accepts a valid edit with its base revision', () => {
    expect(parseSaveRequest({ updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': '0.9' } })).toEqual({
      ok: true,
      updateId: 'U-102',
      baseRevision: 2,
      edits: { 'aeb.ttc_brake_s': '0.9' },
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

});

describe('confirm request', () => {
  it('accepts known test IDs once each', () => {
    expect(
      parseConfirmRequest({ updateId: 'U-102', revision: 2, caseIds: ['mov-mm-30', 'mov-mm-30', 'stat-ro-60'] }),
    ).toEqual({ ok: true, updateId: 'U-102', revision: 2, caseIds: ['mov-mm-30', 'stat-ro-60'] });
  });

  it('rejects an unknown test', () => {
    expect(parseConfirmRequest({ updateId: 'U-102', revision: 2, caseIds: ['mov-hgv-50'] })).toEqual({
      ok: false,
      error: 'Unknown test mov-hgv-50.',
    });
  });

  it('rejects an empty selection', () => {
    expect(parseConfirmRequest({ updateId: 'U-102', revision: 2, caseIds: [] })).toEqual({
      ok: false,
      error: 'Select at least one test.',
    });
  });

  it('rejects an unknown update', () => {
    expect(parseConfirmRequest({ updateId: 'update 9', revision: 2, caseIds: ['mov-mm-30'] })).toMatchObject({ ok: false });
  });
});

describe('import request', () => {
  it('takes a confirmation only when it is exactly true', () => {
    const confirmed = (softwareConfirmed: unknown) => parseImportRequest({ updateId: 'U-102', text: 'x', softwareConfirmed });
    expect([true, 'true', 1, undefined].map((v) => confirmed(v).ok && (confirmed(v) as { softwareConfirmed: boolean }).softwareConfirmed)).toEqual([true, false, false, false]);
  });

  it('accepts pasted text', () => {
    expect(parseImportRequest({ updateId: 'U-102', text: 'test,build\nx,y' })).toEqual({
      ok: true,
      updateId: 'U-102',
      text: 'test,build\nx,y',
      softwareConfirmed: false,
    });
  });

  it('asks for text and bounds its size', () => {
    expect(parseImportRequest({ updateId: 'U-102', text: '   ' })).toEqual({ ok: false, error: 'Paste at least one result row.' });
    expect(parseImportRequest({ updateId: 'U-102' })).toEqual({ ok: false, error: 'Paste at least one result row.' });
    expect(parseImportRequest({ updateId: 'U-102', text: 'x'.repeat(40_001) })).toEqual({ ok: false, error: 'That is too long. Paste at most 100 rows at once.' });
  });
});

describe('resolve request', () => {
  const good = { updateId: 'U-102', runId: 'run-SAMPLE-LAB-0101', kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: '  Soft target shifted before the run.  ' };

  it('accepts a known kind and trims the note', () => {
    expect(parseResolveRequest(good)).toEqual({
      ok: true,
      updateId: 'U-102',
      runId: 'run-SAMPLE-LAB-0101',
      kind: 'setup-fault', technicalServiceRef: 'TS-2026-014',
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

describe('requests that change evidence', () => {
  it('name the update being reviewed, so the server can check who may change it', () => {
    const error = 'The update being reviewed is missing. Reload the page.';
    expect(parseImportRequest({ text: 'test,build' })).toEqual({ ok: false, error });
    expect(parseResolveRequest({ updateId: 'update 9', runId: 'run-LAB-1', kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target drifted.' })).toEqual({ ok: false, error });
  });
});

describe('assessment requests', () => {
  const answers = {
    otherSystems: 'Infotainment assessed separately.',
    changesFunctions: 'no',
    changesApprovalParameter: 'no',
    changesInformationPackage: 'no',
    rxswinAfter: 'R152-SAMPLE-0001',
    affectsType: 'no',
    approvalSought: 'no',
    rationale: 'No approval-relevant value changed.',
    authorityStatus: 'not-notified',
    authorityReference: '',
  };
  const request = { updateId: 'U-102', revision: 2, evidence: 0, assumptions: 'sample-2', answers };

  it('accepts complete answers and trims text', () => {
    expect(parseAssessmentRequest({ ...request, answers: { ...answers, rationale: '  No approval-relevant value changed. ' } })).toEqual({
      ok: true,
      ...request,
    });
  });

  it.each([
    ['the scope note', { otherSystems: '' }, 'Say what else you considered outside the modeled tests.'],
    ['whether the type is affected', { affectsType: 'maybe' }, 'Say whether the change affects the approved type.'],
    ['whether approval was sought', { approvalSought: undefined }, 'Say whether approval was sought.'],
    ['a rationale', { rationale: 'short' }, 'Give the reason in at least 10 characters.'],
    ['a known authority status', { authorityStatus: 'approved' }, 'Choose the authority status.'],
    ['a reference for an answer from the authority', { authorityStatus: 'conformity-accepted' }, "Give the reference of the authority's answer."],
  ])('asks for %s', (_name, patch, error) => {
    expect(parseAssessmentRequest({ ...request, answers: { ...answers, ...patch } })).toEqual({ ok: false, error });
  });

  it('needs the revision and evidence version that were assessed', () => {
    expect(parseAssessmentRequest({ ...request, revision: undefined })).toMatchObject({ ok: false });
    expect(parseAssessmentRequest({ ...request, evidence: -1 })).toMatchObject({ ok: false });
  });
});
