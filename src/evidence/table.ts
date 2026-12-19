// Tables pasted from a spreadsheet (tabs) or a CSV file (commas, quoted fields).

export interface TableRow<C extends string> {
  /** Line in the pasted text, counted from 1 without blank lines. */
  line: number;
  value: (column: C) => string;
}

export type Table<C extends string> = { ok: true; rows: Array<TableRow<C>> } | { ok: false; errors: string[] };

/** Splits one CSV or TSV line. CSV fields may be quoted; "" inside quotes is a quote. */
export function splitLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t');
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
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(field);
      field = '';
    } else field += ch;
  }
  out.push(field);
  return out;
}

export const csvField = (v: string): string => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export const csvLine = (values: readonly string[]): string => values.map(csvField).join(',');

/**
 * Reads a pasted table. The header row is recognised by its first column name and may
 * be left out, if every column is there in the documented order.
 */
export function parseTable<C extends string>(
  text: string,
  columns: readonly C[],
  options: { max: number; empty: string; optional?: readonly C[] },
): Table<C> {
  const lines = text
    .split(/\r?\n/)
    // Keep tabs at the end of a line: they are empty last cells.
    .map((l) => l.replace(/^ +| +$/g, ''))
    .filter((l) => l.replace(/[\t, ]/g, '').length > 0);
  if (lines.length === 0) return { ok: false, errors: [options.empty] };

  const first = splitLine(lines[0]!).map((v) => v.trim().toLowerCase());
  const hasHeader = first[0] === columns[0];
  const header = hasHeader ? first : [...columns];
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
    const cells = splitLine(text_).map((v) => v.trim());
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
