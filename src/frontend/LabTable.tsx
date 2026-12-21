import React, { useMemo, useState } from 'react';
import { Box, Button, HelperMessage, Inline, Label, List, ListItem, SectionMessage, Select, Stack, Text, Textfield, xcss } from '@forge/react';
import type { TestCase } from '../engine/types';
import { convertTable, labHeader, suggestMatch, type Match, type Origin } from '../evidence/lab-table';
import { RUN_COLUMNS, type RunColumn } from '../evidence/run-row';

const fieldWidth = xcss({ width: '270px' });

const COLUMN_LABEL: Record<RunColumn, string> = {
  case: 'Test',
  build: 'Software build',
  variant: 'Vehicle variant',
  test_plan: 'Test plan',
  subject_kph: 'Vehicle speed, km/h',
  target_kph: 'Target speed, km/h',
  load: 'Load',
  lateral_offset_m: 'Lateral offset, m',
  approach_s: 'Straight approach, s',
  ttc_start_s: 'Time to collision at the start, s',
  surface: 'Surface',
  slope_pct: 'Slope, %',
  ambient_c: 'Air temperature, °C',
  light_lux: 'Light, lux',
  fuel_pct: 'Fuel, %',
  impact_kph: 'Impact speed, km/h',
  warning_timing: 'Warning on time',
  warning_modes: 'Warning in two ways',
  braking_demand: 'Braking demand reached',
  activation: 'Active in its speed range',
  date: 'Date',
  source: 'Lab report number',
  brake_ttc_s: 'Time to collision when braking began, s (optional)',
  warning_ttc_s: 'Time to collision at the warning, s (optional)',
};

const SAME = 'same';
const NONE = 'none';

/**
 * For a pasted table with the lab's own columns: shows where each value would come from, lets
 * the user correct it, and turns the table into Warrant's columns. Shows nothing for any other text.
 */
export function LabTable({
  text,
  cases,
  known,
  onConverted,
}: {
  text: string;
  cases: readonly TestCase[];
  /** What is the same for every row unless the table says otherwise. */
  known: Partial<Record<RunColumn, string>>;
  onConverted: (text: string, notes: string[]) => void;
}) {
  const table = useMemo(() => labHeader(text), [text]);
  const headerKey = table?.header.join('\t') ?? '';
  const [changed, setChanged] = useState<{ key: string; match: Match }>({ key: '', match: {} });
  const [all, setAll] = useState(false);
  if (!table) return null;

  const { header, rows } = table;
  const match: Match = { ...suggestMatch(header, known), ...(changed.key === headerKey ? changed.match : {}) };
  const set = (column: RunColumn, origin: Origin | undefined) =>
    setChanged({ key: headerKey, match: { ...(changed.key === headerKey ? changed.match : {}), [column]: origin } });
  const result = convertTable(text, match, cases);
  // Found by name: said in one line. A choice only where something is missing or the same for all rows.
  const found = RUN_COLUMNS.filter((c) => {
    const origin = match[c];
    return origin && 'column' in origin && !(changed.key === headerKey && c in changed.match);
  });
  const missing = new Set<RunColumn>(result.missing);
  const nameOf = (c: RunColumn) => header[(match[c] as { column: number }).column] ?? '';
  // The one worth showing is a name that is not simply ours.
  const example = found.find((c) => !nameOf(c).toLowerCase().startsWith(COLUMN_LABEL[c].split(',')[0]!.toLowerCase()) && c !== 'build');
  const toCheck = RUN_COLUMNS.filter((c) => all || missing.has(c) || (match[c] && !found.includes(c)));
  const options = [
    ...header.map((h, i) => ({ label: h || `Column ${i + 1}`, value: String(i) })),
    { label: 'Same for every row', value: SAME },
    { label: 'Not in the table', value: NONE },
  ];
  const chosen = (o: Origin | undefined) => (!o ? NONE : 'value' in o ? SAME : String(o.column));

  return (
    <SectionMessage appearance="information" title="This table has its own columns. Check where each value comes from">
      <Text>
        {rows.length} {rows.length === 1 ? 'row' : 'rows'}. Units such as m/s are converted, and words such as OK or laden are understood.
      </Text>
      {!all && found.length > 0 && (
        <Text>
          {found.length} of {found.length + toCheck.length} matched by name{example ? `, such as ${COLUMN_LABEL[example]} from "${nameOf(example)}"` : ''}.
          {toCheck.length > 0 ? ' Check the rest:' : ''}
        </Text>
      )}
      <Inline space="space.200" rowSpace="space.100" shouldWrap>
        {toCheck.map((c) => {
          const origin = match[c];
          return (
            <Box key={c} xcss={fieldWidth}>
              <Stack space="space.050">
                <Label labelFor={`lab-${c}`}>{COLUMN_LABEL[c]}</Label>
                <Select
                  inputId={`lab-${c}`}
                  options={options}
                  value={options.find((o) => o.value === chosen(origin))}
                  onChange={(o: { value: string } | null) =>
                    o && set(c, o.value === NONE ? undefined : o.value === SAME ? { value: known[c] ?? '' } : { column: Number(o.value) })
                  }
                />
                {origin && 'value' in origin && (
                  <Textfield aria-label={`${COLUMN_LABEL[c]} for every row`} name={`lab-${c}-value`} value={origin.value} onChange={(e) => set(c, { value: String(e.target.value ?? '') })} />
                )}
              </Stack>
            </Box>
          );
        })}
      </Inline>
      {result.notes.length > 0 && (
        <List type="unordered">
          {result.notes.map((n) => (
            <ListItem key={n}>{n}</ListItem>
          ))}
        </List>
      )}
      {result.missing.length > 0 && <HelperMessage>Still missing: {result.missing.map((c) => COLUMN_LABEL[c]).join('; ')}. Warrant does not guess them.</HelperMessage>}
      <Inline space="space.100">
        <Button appearance="primary" onClick={() => onConverted(result.text, result.notes)} isDisabled={result.missing.length > 0}>
          Use these columns
        </Button>
        {!all && (
          <Button appearance="subtle" onClick={() => setAll(true)}>
            See or change every match
          </Button>
        )}
      </Inline>
    </SectionMessage>
  );
}
