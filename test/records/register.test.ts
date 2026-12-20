import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { reportAccounts } from '../../src/privacy/accounts';
import { saveAssessment, type AssessmentAnswers } from '../../src/records/assessment';
import { auditFile, verifyAuditFile } from '../../src/records/audit-file';
import { attachAssessment } from '../../src/records/post';
import { toRecordViews } from '../../src/records/record-view';
import { rxswinRegister } from '../../src/records/register';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { approvalRegister } from '../../src/view/register-view';
import { loadReview } from '../../src/updates/review';
import { parseAssessmentRequest } from '../../src/view/requests';
import { PLAN, fakeDeps } from '../fakes/deps';

const ANSWERS: AssessmentAnswers = {
  otherSystems: 'Lane keeping reviewed separately.',
  changesFunctions: 'no',
  changesApprovalParameter: 'yes',
  changesInformationPackage: 'yes',
  rxswinAfter: 'R152-SAMPLE-0002',
  integrityReference: 'SHA-256 3f1c… in SUMS record 88',
  affectsType: 'yes',
  approvalSought: 'yes',
  rationale: 'The brake threshold is approval relevant.',
  authorityStatus: 'notified-pending',
  authorityReference: '',
};

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const assess = async (id: string, patch: Partial<AssessmentAnswers> = {}) => {
    const { vector } = (await loadReview(f.store, id))!;
    f.advance(1000);
    const saved = await saveAssessment(f.deps, { updateId: id, revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers: { ...ANSWERS, ...patch } });
    if (!saved.ok) throw new Error(saved.error);
    return saved.record;
  };
  return { ...f, assess };
}

describe('the RXSWIN register', () => {
  it('lists the approved software and what each assessment says comes after it', async () => {
    const f = await loaded();
    const record = await f.assess('U-102');
    const entries = rxswinRegister(SAMPLE_CATALOG, [record]);
    expect(entries.map((e) => [e.rxswin, e.parameters['aeb.ttc_brake_s'], e.components['aeb-ctrl'], e.integrityReference, e.notes])).toEqual([
      ['R152-SAMPLE-0001', 1.2, '4.1.0', null, []],
      ['R152-SAMPLE-0002', 1.1, '4.1.0', 'SHA-256 3f1c… in SUMS record 88', []],
    ]);
  });

  it('objects when an extension was granted and the RXSWIN stayed', async () => {
    const f = await loaded();
    const record = await f.assess('U-102', { rxswinAfter: 'R152-SAMPLE-0001', authorityStatus: 'extension-granted', authorityReference: 'KBA-1' });
    const note = 'An extension was granted, so the RXSWIN has to change (R156 7.2.1.2.1).';
    expect(rxswinRegister(SAMPLE_CATALOG, [record])[1]!.notes).toEqual([note]);
    const review = (await loadReview(f.store, 'U-102'))!;
    expect(toRecordViews([record], review)[0]!.attention).toContain(note);
  });

  it('objects when one new RXSWIN names two different pieces of software', async () => {
    const f = await loaded();
    const records = [await f.assess('U-101'), await f.assess('U-102')];
    expect(rxswinRegister(SAMPLE_CATALOG, records)[2]!.notes).toEqual([
      'U-101-A1 gives the same RXSWIN to other software; each has to be unique (R156 7.2.1.2.1).',
    ]);
  });

  it('shows only the latest assessment of each update, and only updates the viewer can open', async () => {
    const f = await loaded();
    await f.assess('U-102', { rxswinAfter: 'R152-SAMPLE-0009' });
    await f.assess('U-102');
    await f.assess('U-101', { rxswinAfter: 'R152-SAMPLE-0001' });
    const rows = async () => (await approvalRegister(f.deps, SAMPLE_CATALOG)).map((r) => [r.rxswin, r.source, r.authority]);
    expect(await rows()).toEqual([
      ['R152-SAMPLE-0001', 'Approval', 'Approved'],
      ['R152-SAMPLE-0002', 'U-102-A2', 'Notified, answer pending'],
      ['R152-SAMPLE-0001', 'U-101-A1', 'Notified, answer pending'],
    ]);
    f.jira.hidden.add(f.jira.byKey('KAN-2').id);
    expect(await rows()).toHaveLength(2);
  });

  it('names what differs from the approved software', async () => {
    const f = await loaded();
    await f.assess('U-102');
    await f.assess('U-101', { rxswinAfter: 'R152-SAMPLE-0001' });
    expect((await approvalRegister(f.deps, SAMPLE_CATALOG)).map((r) => r.changed)).toEqual([
      [],
      ['Brake threshold 1.2 s to 1.1 s'],
      ['Media app 9.0.0 to 9.1.0', 'Display theme dark to light'],
    ]);
  });

  it('keeps the integrity reference optional', () => {
    const request = { updateId: 'U-102', revision: 2, evidence: 0, assumptions: 'sample-2' };
    const { integrityReference: _left, ...without } = ANSWERS;
    const parsed = parseAssessmentRequest({ ...request, answers: without });
    expect(parsed.ok && 'integrityReference' in parsed.answers).toBe(false);
    const given = parseAssessmentRequest({ ...request, answers: ANSWERS });
    expect(given.ok && given.answers.integrityReference).toBe('SHA-256 3f1c… in SUMS record 88');
  });
});

describe('the assessment as a file', () => {
  const check = (text: string, ...more: string[]) => {
    const path = join(mkdtempSync(join(tmpdir(), 'warrant-file-')), 'a.json');
    writeFileSync(path, text);
    try {
      return execFileSync(process.execPath, ['scripts/verify-assessment.mjs', path, ...more], { encoding: 'utf8' });
    } catch (e) {
      return (e as { stdout: string }).stdout;
    }
  };

  it('can be verified without Warrant, by a script that shares no code with it', async () => {
    const f = await loaded();
    const record = await f.assess('U-102');
    const { name, text } = auditFile(record);
    expect(name).toBe('U-102-A1.json');
    expect(verifyAuditFile(text)).toBe(true);
    const said = check(text, record.digest);
    expect(said).toContain('5 of 10 cases keep their evidence');
    expect(said).toContain(`SHA-256 ${record.digest}`);
    expect(said).toContain('Unchanged since it was saved.');
  });

  it('does not call a file unchanged on its own word', async () => {
    const f = await loaded();
    const record = await f.assess('U-102');
    const said = check(auditFile(record).text);
    expect(said).not.toContain('Unchanged');
    expect(said).toContain('Compare the SHA-256 above with the one in the Jira comment');
  });

  it('puts the fingerprint into a comment beside the attached file', async () => {
    const f = await loaded();
    const record = await f.assess('U-102');
    expect(await attachAssessment(f.deps, 'U-102', record.id)).toMatchObject({ ok: true });
    const issue = f.jira.byKey((await f.store.getUpdate('U-102'))!.issueKey);
    expect(issue.files.map((x) => x.name)).toEqual(['U-102-A1.json']);
    expect(issue.comments).toEqual([expect.stringContaining(`SHA-256 ${record.digest}`)]);
  });

  it('shows any change, also when the digest in the file was changed with it', async () => {
    const f = await loaded();
    const record = await f.assess('U-102');
    const { text } = auditFile(record);
    const changed = text.replace('"needs-evidence"', '"carried-forward"');
    expect(verifyAuditFile(changed)).toBe(false);
    expect(check(changed)).toContain('it was changed');
    const forged = auditFile({ ...record, reviewer: 'someone-else', digest: '' });
    const own = JSON.parse(forged.text) as { digest: string; record: unknown };
    const { digestOf } = await import('../../src/records/digest');
    own.digest = digestOf(own.record);
    expect(check(JSON.stringify(own), record.digest)).toContain('does not match the digest you gave');
  });

  it('says when its digest was renewed because an account was closed', async () => {
    const f = await loaded();
    const record = await f.assess('U-102');
    await reportAccounts(f.deps, async (accounts) => accounts.map((a) => ({ accountId: a.accountId, status: 'closed' as const })));
    const renewed = (await f.store.listRecords('U-102'))[0]!;
    const { text } = auditFile(renewed);
    expect(check(text)).toContain(`Before that: ${record.digest}`);
    expect(check(text, renewed.digest)).toContain('Unchanged since it was saved.');
    // The comment still has the old one. The file alone cannot show that only the account id went.
    expect(check(text, record.digest)).toContain('The digest you gave is the one from before');
  });

  it('is attached to the work item of the update', async () => {
    const f = await loaded();
    await f.assess('U-102');
    expect(await attachAssessment(f.deps, 'U-102', 'U-102-A1')).toEqual({ ok: true, issueKey: 'KAN-2', name: 'U-102-A1.json' });
    expect(verifyAuditFile(f.jira.byKey('KAN-2').files[0]!.text)).toBe(true);
    expect(await attachAssessment(f.deps, 'U-102', 'U-101-A1')).toMatchObject({ ok: false });
  });
});
