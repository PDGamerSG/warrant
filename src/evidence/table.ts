// Tables pasted from a spreadsheet (tabs) or a CSV file (commas, or semicolons where the
// comma is the decimal sign, with quoted fields).

export interface TableRow<C extends string> {
  /** Line in the pasted text, counted from 1 without blank lines. */
  line: number;
  value: (column: C) => string;
}

export type Table<C extends string> = { ok: true; rows: Array<TableRow<C>> } | { ok: false; errors: string[] };

type Separator = '\t' | ';' | ',';

/** The one that splits the first line into the most cells. "39,4" is a number, so commas inside numbers do not count beside semicolons. */
function separatorOf(firstLine: string): Separator {
  if (firstLine.includes('\t')) return '\t';
  const bare = firstLine.replace(/"(?:[^"]|"")*"/g, '');
  const semicolons = bare.split(';').length;
  return semicolons > 1 && semicolons >= bare.replace(/(\d),(\d)/g, '$1$2').split(',').length ? ';' : ',';
}

/** Where the comma does not separate cells, "39,4" is a number with a decimal comma. */
const decimalPoint = (cell: string) => (/^-?\d+,\d+$/.test(cell) ? cell.replace(',', '.') : cell);

/** Splits one line. Fields may be quoted; "" inside quotes is a quote. */
function splitLine(line: string, separator: Separator): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (ch === separator) {
      out.push(field);
      field = '';
    } else field += ch;
  }
  out.push(field);
  return out.map((f) => (separator === ',' ? f.trim() : decimalPoint(f.trim())));
}

export const csvField = (v: string): string => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export const csvLine = (values: readonly string[]): string => values.map(csvField).join(',');

const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    // Keep tabs at the end of a line: they are empty last cells.
    .map((l) => l.replace(/^ +| +$/g, ''))
    .filter((l) => l.replace(/[\t;, ]/g, '').length > 0);

/** The cells of a pasted table, whatever its columns are. Null when there is nothing. */
export function splitTable(text: string): string[][] | null {
  const lines = linesOf(text.replace(/^\uFEFF/, ''));
  if (lines.length === 0) return null;
  const separator = separatorOf(lines[0]!);
  return lines.map((l) => splitLine(l, separator));
}

/**
 * Reads a pasted table. The header row is recognised by its column names, in any order, and may
 * be left out, if every column is there in the documented order. `tail` is how many of the
 * last columns may be missing then, all of them together.
 */
export function parseTable<C extends string>(
  text: string,
  columns: readonly C[],
  options: { max: number; empty: string; optional?: readonly C[]; tail?: number },
): Table<C> {
  const lines = linesOf(text);
  if (lines.length === 0) return { ok: false, errors: [options.empty] };

  const separator = separatorOf(lines[0]!);
  const first = splitLine(lines[0]!, separator).map((v) => v.toLowerCase());
  // One wrong name in it is reported below, so most of them are enough.
  const hasHeader = first[0] === columns[0] || first.filter((v) => (columns as readonly string[]).includes(v)).length > first.length / 2;
  const short = columns.length - (options.tail ?? 0);
  const header = hasHeader ? first : columns.slice(0, first.length === short ? short : columns.length);
  if (hasHeader) {
    const optional = options.optional ?? [];
    const errors = [
      ...columns.filter((c) => !optional.includes(c) && !header.includes(c)).map((c) => `Missing column: ${c}.`),
      ...header.filter((h) => !(columns as readonly string[]).includes(h)).map((h) => `Unknown column: ${h || '(empty)'}.`),
    ];
    if (errors.length > 0) return { ok: false, errors };
  }

  const data = hasHeader ? lines.slice(1) : lines;
  if (data.length === 0) return { ok: false, errors: [options.empty] };
  if (data.length > options.max) return { ok: false, errors: [`Paste at most ${options.max} rows at once; found ${data.length}.`] };

  const errors: string[] = [];
  const rows = data.map((text_, i): TableRow<C> => {
    const cells = splitLine(text_, separator);
    if (cells.length !== header.length) {
      const where = data.length > 1 ? `Row ${i + 1}: expected` : 'Expected';
      errors.push(
        hasHeader
          ? `${where} ${header.length} values to match the header, found ${cells.length}.`
          : `${where} ${columns.length} values in the documented order, found ${cells.length}.`,
      );
    }
    return { line: i + 1, value: (c) => cells[header.indexOf(c)] ?? '' };
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, rows };
}

export function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
