import { describe, expect, it } from 'vitest';
import type { StoredUpdate } from '../../src/store/types';
import { knownUpdates } from '../../src/updates/known';

const stored = (id: string, approvalId = 'sample-approval'): StoredUpdate => ({
  id,
  approvalId,
  summary: `About ${id}`,
  issueId: `1${id}`,
  issueKey: `KAN-${id}`,
  currentRevision: 1,
  createdMs: 0,
});
const rows = (list: StoredUpdate[], visible = list.map((u) => u.id)) => knownUpdates(list, new Set(visible)).map((u) => [u.id, u.stored]);

describe('the updates a page offers', () => {
  it('are the sample previews before anything is loaded', () => {
    expect(rows([])).toEqual([['U-101', false], ['U-102', false]]);
  });

  it('keep the preview of a sample update whose load did not finish', () => {
    expect(rows([stored('U-101')])).toEqual([['U-101', true], ['U-102', false]]);
  });

  it('keep the sample previews beside updates of your own approval', () => {
    expect(rows([stored('U-104', 'A-1')])).toEqual([['U-101', false], ['U-102', false], ['U-104', true]]);
  });

  it('hide the key of a work item the viewer cannot open', () => {
    expect(knownUpdates([stored('U-101'), stored('U-102')], new Set(['U-102'])).map((u) => u.issueKey)).toEqual([null, 'KAN-U-102']);
  });
});
