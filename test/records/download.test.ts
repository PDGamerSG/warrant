import { describe, expect, it } from 'vitest';
import { fileToSave } from '../../src/records/download';
import { saveAssessment } from '../../src/records/assessment';
import { verifyAuditFile } from '../../src/records/audit-file';
import { signAssessment } from '../../src/records/sign';
import { attachDossier } from '../../src/records/post';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';

async function assessed() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const { vector } = (await loadReview(f.store, 'U-102'))!;
  const saved = await saveAssessment(f.deps, {
    updateId: 'U-102',
    revision: vector.revision,
    evidence: vector.evidence,
    assumptions: vector.assumptions,
    answers: {
      otherSystems: 'Lane keeping reviewed separately.',
      changesFunctions: 'no',
      changesApprovalParameter: 'yes',
      changesInformationPackage: 'yes',
      rxswinAfter: 'R152-SAMPLE-0002',
      affectsType: 'yes',
      approvalSought: 'yes',
      rationale: 'The brake threshold is approval relevant.',
      authorityStatus: 'notified-pending',
      authorityReference: '',
    },
  });
  if (!saved.ok) throw new Error(saved.error);
  return { ...f, record: saved.record };
}
const bytes = (base64: string) => Buffer.from(base64, 'base64');

describe('files to save on the own computer', () => {
  it('are the same ones that can be attached to the work item', async () => {
    const f = await assessed();
    const dossier = await fileToSave(f.deps, 'U-102', 'dossier', f.record.id);
    expect(dossier).toMatchObject({ ok: true, name: 'U-102-A1-dossier.pdf', type: 'application/pdf' });
    await attachDossier(f.deps, 'U-102', f.record.id);
    if (dossier.ok) expect(bytes(dossier.base64).toString('latin1')).toBe(f.jira.byKey('KAN-2').files[0]!.text);

    const audit = await fileToSave(f.deps, 'U-102', 'record', f.record.id);
    expect(audit).toMatchObject({ ok: true, name: 'U-102-A1.json', type: 'application/json' });
    if (audit.ok) expect(verifyAuditFile(bytes(audit.base64).toString('utf8'))).toBe(true);

    const sheet = await fileToSave(f.deps, 'U-102', 'sheet', '');
    expect(sheet).toMatchObject({ ok: true, name: 'U-102-r2-lab-sheet.csv', type: 'text/csv' });
    if (sheet.ok) expect(bytes(sheet.base64).toString('utf8').split('\n')[0]).toContain('case,build');
  });

  it('are not made from an assessment of another update, or for an update without open tests', async () => {
    const f = await assessed();
    expect(await fileToSave(f.deps, 'U-101', 'dossier', f.record.id)).toMatchObject({ ok: false });
    expect(await fileToSave(f.deps, 'U-101', 'sheet', '')).toEqual({ ok: false, error: 'No test of U-101 needs a new run.' });
  });

  it('say in the dossier whether a second person signed', async () => {
    const f = await assessed();
    const text = async () => {
      const { toDossier } = await import('../../src/records/dossier');
      const { SAMPLE_CATALOG } = await import('../../src/sample/aeb-sample');
      const [signature] = await f.store.listSignatures('U-102');
      const { blocks } = toDossier({ record: f.record, catalog: SAMPLE_CATALOG, issueKey: 'KAN-2', summary: 'x', assumptions: [], signature });
      return JSON.stringify(blocks);
    };
    expect(await text()).toContain('No second person has signed this assessment in Warrant yet.');
    await signAssessment({ ...f.deps, actor: 'reviewer-2' }, { updateId: 'U-102', recordId: f.record.id, digest: f.record.digest, decision: 'agreed', note: '' });
    expect(await text()).toContain('A second person signed this assessment in Warrant on 2026-12-01 and agrees with it.');
  });
});
