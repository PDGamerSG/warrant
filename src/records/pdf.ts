// Lays a dossier out on A4 pages. It knows nothing about what the text means.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { Dossier } from './dossier';

/** Height of the lines to sign on, with room for the pen and the words below. */
const SIGNATURES = 50;
const PAGE = { width: 595.28, height: 841.89, margin: 48, bottom: 56 };
const WIDTH = PAGE.width - 2 * PAGE.margin;
const INK = rgb(0.09, 0.13, 0.2);
const GREY = rgb(0.38, 0.42, 0.49);
const LINE = rgb(0.82, 0.84, 0.87);
const SHADE = rgb(0.95, 0.96, 0.97);

const REPLACED: Record<string, string> = { '→': 'to', '≈': '~', '≤': '<=', '≥': '>=', '\u202f': ' ', '\u00a0': ' ', '\u2011': '-' };

/** The built-in fonts cover Western European text. Anything else prints as "?", and the last page says so. */
function printable(font: PDFFont, text: string): { text: string; lost: boolean } {
  const known = new Set(font.getCharacterSet());
  let lost = false;
  const out = [...text.replace(/\s+/g, ' ')].map((ch) => {
    const c = REPLACED[ch] ?? ch;
    if ([...c].every((x) => known.has(x.codePointAt(0)!))) return c;
    lost = true;
    return '?';
  });
  return { text: out.join(''), lost };
}

/** Breaks text into lines, also inside a word that is wider than the line. */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    while (!fits(line)) {
      let n = line.length - 1;
      while (n > 1 && !fits(line.slice(0, n))) n -= 1;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  return [...lines, line];
}

export async function renderPdf(dossier: Dossier, savedAt: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [regular, bold] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  const first = dossier.blocks.find((b) => b.kind === 'title');
  if (first) pdf.setTitle(first.text);
  pdf.setCreator('Warrant');
  pdf.setProducer('Warrant');
  // The record's own time, so that the same record always gives the same file.
  pdf.setCreationDate(new Date(savedAt));
  pdf.setModificationDate(new Date(savedAt));

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;
  let lost = false;
  const clean = (text: string, font = regular) => {
    const r = printable(font, text);
    lost ||= r.lost;
    return r.text;
  };
  const room = (height: number) => {
    if (y - height >= PAGE.bottom) return;
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
  };
  const write = (text: string, { size = 9.5, font = regular, after = 5 }: { size?: number; font?: PDFFont; after?: number } = {}) => {
    const leading = size * 1.35;
    for (const line of wrap(clean(text, font), font, size, WIDTH)) {
      room(leading);
      y -= leading;
      page.drawText(line, { x: PAGE.margin, y: y + size * 0.25, size, font, color: INK });
    }
    y -= after;
  };

  const [size, pad] = [8.5, 4];
  const leading = size * 1.3;
  const measure = (cells: string[], font: PDFFont, widths: number[]) => {
    const lines = cells.map((c, i) => wrap(clean(c, font), font, size, widths[i]! * WIDTH - 2 * pad));
    return { lines, height: Math.max(...lines.map((l) => l.length)) * leading + 2 * pad };
  };
  /** The head of a table and its first row, which stay together. */
  const startOfTable = (head: string[], widths: number[], rows: string[][]) =>
    (head.some(Boolean) ? measure(head, bold, widths).height : 0) + (rows[0] ? measure(rows[0], regular, widths).height : 0);
  /** What has to fit below a heading, so that it never stands alone at the foot of a page. */
  const below = (i: number): number => {
    const next = dossier.blocks[i + 1];
    if (next?.kind === 'table') return startOfTable(next.head, next.widths, next.rows);
    if (next?.kind !== 'text') return 0;
    const lines = wrap(clean(next.text), regular, 9.5, WIDTH).length;
    return lines > 3 ? 3 * 9.5 * 1.35 : lines * 9.5 * 1.35 + 5 + (dossier.blocks[i + 2]?.kind === 'table' ? below(i + 1) : 0);
  };

  const table = (head: string[], widths: number[], rows: string[][]) => {
    const columns = widths.map((w) => w * WIDTH);
    const row = (cells: string[], font: PDFFont, shaded: boolean) => {
      const { lines, height } = measure(cells, font, widths);
      const before = page;
      room(height);
      if (before !== page && !shaded && head.some(Boolean)) row(head, bold, true);
      if (shaded) page.drawRectangle({ x: PAGE.margin, y: y - height, width: WIDTH, height, color: SHADE });
      let x = PAGE.margin;
      lines.forEach((cell, i) => {
        cell.forEach((line, n) => page.drawText(line, { x: x + pad, y: y - pad - (n + 1) * leading + size * 0.3, size, font: !shaded && i === 0 && !head.some(Boolean) ? bold : font, color: INK }));
        x += columns[i]!;
      });
      y -= height;
      page.drawLine({ start: { x: PAGE.margin, y }, end: { x: PAGE.margin + WIDTH, y }, thickness: 0.5, color: LINE });
    };
    room(startOfTable(head, widths, rows));
    if (head.some(Boolean)) row(head, bold, true);
    for (const cells of rows) row(cells, regular, false);
    y -= 9;
  };

  for (const [index, b] of dossier.blocks.entries()) {
    if (b.kind === 'title') write(b.text, { size: 17, font: bold, after: 6 });
    else if (b.kind === 'heading') {
      room(Math.max(70, 7 + 12 * 1.35 + 4 + below(index)));
      if (y < PAGE.height - PAGE.margin) y -= 7;
      write(b.text, { size: 12, font: bold, after: 4 });
    } else if (b.kind === 'text') {
      // Nobody signs an empty page: the last sentence goes along with the signatures.
      if (dossier.blocks[index + 1]?.kind === 'signatures') room(wrap(clean(b.text), regular, 9.5, WIDTH).length * 9.5 * 1.35 + 5 + SIGNATURES);
      write(b.text, { font: b.strong ? bold : regular });
    }
    else if (b.kind === 'table') table(b.head, b.widths, b.rows);
    else {
      room(SIGNATURES);
      y -= SIGNATURES - 11;
      b.lines.forEach((label, i) => {
        const x = PAGE.margin + i * (WIDTH / b.lines.length);
        page.drawLine({ start: { x, y }, end: { x: x + WIDTH / b.lines.length - 24, y }, thickness: 0.7, color: GREY });
        page.drawText(clean(`${label}: name, date, signature`), { x, y: y - 11, size: 8, font: regular, color: GREY });
      });
      y -= 11;
    }
  }
  if (lost) write('Some characters could not be printed and stand as "?". The record in Warrant has them.', { size: 8 });

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const number = `${i + 1} / ${pages.length}`;
    p.drawText(clean(dossier.footer), { x: PAGE.margin, y: 30, size: 7, font: regular, color: GREY });
    p.drawText(number, { x: PAGE.width - PAGE.margin - regular.widthOfTextAtSize(number, 7), y: 30, size: 7, font: regular, color: GREY });
  });
  return pdf.save();
}
