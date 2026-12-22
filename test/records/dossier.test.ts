import { PDFDocument, PDFRawStream, decodePDFRawStream, type PDFArray } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { importRuns } from '../../src/evidence/import';
import { exampleFailedRow } from '../../src/evidence/run-row';
import { recordResolution } from '../../src/evidence/resolve';
import { saveAssessment, type AssessmentAnswers } from '../../src/records/assessment';
import { toDossier, type Dossier } from '../../src/records/dossier';
import { renderPdf } from '../../src/records/pdf';
import { attachDossier } from '../../src/records/post';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';

const ANSWERS: AssessmentAnswers = {
  otherSystems: 'False reactions driven again, report FR-7 (sample).',
  changesFunctions: 'no',
  changesApprovalParameter: 'yes',
  changesInformationPackage: 'yes',
  rxswinAfter: 'R152-SAMPLE-0002',
  affectsType: 'yes',
  approvalSought: 'yes',
  rationale: 'The brake threshold is approval relevant.',
  authorityStatus: 'notified-pending',
  authorityReference: 'RDW-2026-118',
};

async function assessed() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  const review = async () => (await loadReview(f.store, 'U-102'))!;
  const assess = async () => {
    const { vector } = await review();
    const saved = await saveAssessment(f.deps, { updateId: 'U-102', revision: vector.revision, evidence: vector.evidence, assumptions: vector.assumptions, answers: ANSWERS });
    if (!saved.ok) throw new Error(saved.error);
    return saved.record;
  };
  const dossier = async () =>
    toDossier({ record: await assess(), catalog: SAMPLE_CATALOG, issueKey: 'KAN-2', summary: 'AEB brake threshold change', assumptions: SAMPLE_CATALOG.assumptions });
  return { ...f, review, assess, dossier };
}

/** The words drawn on one page. pdf-lib writes them as hexadecimal strings into compressed streams. */
function textOf(pdf: PDFDocument, page: number): string {
  const contents = pdf.getPage(page).node.normalizedEntries().Contents as PDFArray;
  return contents
    .asArray()
    .map((ref) => pdf.context.lookup(ref))
    .filter((stream): stream is PDFRawStream => stream instanceof PDFRawStream)
    .map((stream) => Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1'))
    .flatMap((stream) => [...stream.matchAll(/<([0-9A-F]+)> Tj/g)].map((m) => Buffer.from(m[1]!, 'hex').toString('latin1')))
    .join('\n');
}

const words = (d: Dossier) => d.blocks.map((b) => (b.kind === 'table' ? [b.head, ...b.rows].map((r) => r.join(' | ')).join('\n') : b.kind === 'signatures' ? b.lines.join('; ') : b.text)).join('\n');

describe('the dossier for the Technical Service', () => {
  it('says what changed, what every test rests on and what was not decided', async () => {
    const d = await (await assessed()).dossier();
    const text = words(d);
    expect(d.fileName).toBe('U-102-A1-dossier.pdf');
    expect(text).toContain('Brake threshold (aeb.ttc_brake_s) | 1.2 s | 1.1 s');
    expect(text).toContain('5 of 10 tests still count. 9 runs still to drive.');
    expect(text).toContain('RXSWIN before and after | R152-SAMPLE-0001 / R152-SAMPLE-0002');
    expect(text).toMatch(/Stationary car, 60 km\/h, fully loaded \| Still counts \| SAMPLE-LAB-\d{4} \(2026-09-02\), SAMPLE-LAB-\d{4} \(2026-09-02\)/);
    expect(text).toMatch(/Stationary car, 20 km\/h, fully loaded \| Still counts, by assumption \| .+ Accepted under assumption EQ-1\./);
    expect(text).toContain('Moving car, 30 km/h, driver only | Needs new runs (2 runs) | -');
    expect(text).toContain('while brake threshold stays from 1 to 1.2 s. Used for 4 tests.');
    expect(text).toContain('False reactions: ');
    expect(text).toContain('False reactions driven again, report FR-7 (sample).');
    expect(text).toContain('This is not a test report and not an approval.');
    expect(text).toContain('Reviewed by a second person');
    expect(text).toContain('every test result in this dossier are fictional');
  });

  it('lists all software the tests rest on, not only what changed', async () => {
    const d = await (await assessed()).dossier();
    const text = words(d);
    expect(text).toContain('Brake threshold | 1.2 s | 1.1 s | every braking test');
    expect(text).toContain('Warning lead time | 2 s | the same | every braking test');
    expect(text).toContain('Braking controller | 4.1.0 | the same | every braking test; also serves UN R13-H');
    expect(text).toMatch(/Declared to influence no braking test: .*Media app/);
    expect(text).not.toContain('Media app | ');
    expect(d.blocks.filter((b) => b.kind === 'heading').map((b) => b.text.split('.')[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });

  // Seen in the PDF of the sample: heading and table head at the foot of page 1, every row on page 2.
  it('never leaves the head of a table alone at the foot of a page', async () => {
    const d = await (await assessed()).dossier();
    const table = d.blocks.findIndex((b) => b.kind === 'table' && b.head[0] === 'Test');
    const filler = { kind: 'text', text: 'One line.' } as const;
    for (let lines = 0; lines < 45; lines++) {
      const blocks = [...Array.from({ length: lines }, () => filler), ...d.blocks.slice(table - 2, table + 1)];
      const pdf = await PDFDocument.load(await renderPdf({ ...d, blocks }, '2026-12-01T09:00:00.000Z'));
      const pages = pdf.getPages().map((_, i) => textOf(pdf, i));
      const [heading, head, row] = ['Every test and what it rests on', 'Lab reports', 'Stationary car, 20 km/h, fully loaded'].map((t) => pages.findIndex((p) => p.includes(t)));
      expect([heading, head]).toEqual([row, row]);
    }
  });

  it('never asks for signatures on an empty page', async () => {
    const d = await (await assessed()).dossier();
    const filler = { kind: 'text', text: 'One line.' } as const;
    for (let lines = 20; lines < 45; lines++) {
      const pdf = await PDFDocument.load(await renderPdf({ ...d, blocks: [...Array.from({ length: lines }, () => filler), ...d.blocks.slice(-2)] }, '2026-12-01T09:00:00.000Z'));
      const last = textOf(pdf, pdf.getPageCount() - 1);
      expect(last).toContain('Prepared by: name, date, signature');
      expect(last).toContain('No second person has signed');
    }
    expect((await PDFDocument.load(await renderPdf(d, '2026-12-01T09:00:00.000Z'))).getPageCount()).toBe(2);
  });

  it('never leaves out a failed run, with or without its cause', async () => {
    const f = await assessed();
    const row = exampleFailedRow({ buildId: (await f.review()).revision.buildId, date: '2026-12-01', vehicleVariant: SAMPLE_APPROVAL.vehicleVariant, testPlanRevision: SAMPLE_APPROVAL.testPlanRevision });
    const done = await importRuns(f.deps, SAMPLE_CATALOG, row);
    if (!done.ok) throw new Error('the row should import');
    expect(words(await f.dossier())).toContain('Not documented yet.');
    await recordResolution(f.deps, SAMPLE_CATALOG, { runId: done.imported[0]!.id, kind: 'setup-fault', technicalServiceRef: 'TS-2026-014', note: 'Target drifted before the run.' });
    expect(words(await f.dossier())).toContain('Fault in the test setup, TS-2026-014. Target drifted before the run.');
  });

  it('becomes a PDF with the record’s fingerprint, the same each time, on the work item', async () => {
    const f = await assessed();
    const record = await f.assess();
    expect(await attachDossier(f.deps, 'U-102', record.id)).toEqual({ ok: true, issueKey: 'KAN-2', name: 'U-102-A1-dossier.pdf' });
    await attachDossier(f.deps, 'U-102', record.id);
    const [a, b] = f.jira.byKey('KAN-2').files;
    expect(a!.text.startsWith('%PDF-')).toBe(true);
    expect(b!.text).toBe(a!.text);
    const pdf = await PDFDocument.load(Buffer.from(a!.text, 'latin1'));
    expect(pdf.getTitle()).toBe('Evidence dossier for software update U-102');
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    expect(await attachDossier(f.deps, 'U-102', 'U-101-A1')).toMatchObject({ ok: false });
  });

  it('prints text in other scripts and very long words instead of failing', async () => {
    const d = await (await assessed()).dossier();
    const odd: Dossier = { ...d, blocks: [{ kind: 'title', text: 'मापन → 試験 ≤ 3' }, { kind: 'text', text: 'x'.repeat(400) }, { kind: 'table', head: ['a', 'b'], widths: [0.5, 0.5], rows: Array.from({ length: 80 }, () => ['y'.repeat(90), '']) }] };
    const pdf = await PDFDocument.load(await renderPdf(odd, '2026-12-20T10:00:00Z'));
    expect(pdf.getPageCount()).toBeGreaterThan(2);
  });
});
