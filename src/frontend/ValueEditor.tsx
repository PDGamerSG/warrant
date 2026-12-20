import React from 'react';
import { Box, Button, Heading, Inline, Label, Range, Select, Stack, Strong, Text, Textfield, xcss } from '@forge/react';
import type { MapRange, MapView } from '../view/map-view';
import { plainChange } from '../view/value-grid';
import { AskRovo } from './AskRovo';
import { ValueGrid } from './ValueGrid';

const left = xcss({ width: '34%', minWidth: '360px' });
const right = xcss({ width: '63%', minWidth: '660px' });

const keeps = (state: string) => state.startsWith('carried-forward');
const tests = (n: number) => `${n} ${n === 1 ? 'test' : 'tests'}`;

/** Tries a value: the verdict, the cases and the chart follow without a server call. */
export function ValueEditor({
  updateId,
  maps,
  map,
  text,
  at,
  saved,
  labels,
  nextRevision,
  canSave,
  busy,
  onParameter,
  onChange,
  onSave,
  onReset,
}: {
  updateId: string;
  maps: MapView[];
  map: MapView;
  /** What the number field holds. */
  text: string;
  /** The range the value falls in; undefined when the text is not a value in bounds. */
  at: MapRange | undefined;
  /** The range of the saved value. */
  saved: MapRange | undefined;
  /** Test names by id. */
  labels: Map<string, string>;
  nextRevision: number;
  canSave: boolean;
  busy: boolean;
  onParameter: (key: string) => void;
  onChange: (text: string) => void;
  onSave: () => void;
  onReset: () => void;
}) {
  const isDraft = at !== undefined && Number(text) !== map.proposed;
  const crossed = (from: boolean) =>
    at && saved
      ? Object.keys(saved.cases).filter((id) => keeps(saved.cases[id]!.state) === from && keeps(at.cases[id]!.state) !== from).length
      : 0;
  const [lost, gained] = [crossed(true), crossed(false)];
  const plain = isDraft ? plainChange(map, Number(text)) : null;
  const options = maps.map((m) => ({ label: m.label, value: m.parameter }));

  return (
    <Inline space="space.200" alignBlock="start" shouldWrap rowSpace="space.200">
      <Box xcss={left}>
        <Stack space="space.100">
          <Heading size="small">Try another value</Heading>
          <Label labelFor="warrant-parameter">Value to change</Label>
          <Select
            inputId="warrant-parameter"
            options={options}
            value={options.find((o) => o.value === map.parameter)}
            onChange={(o: { value: string } | null) => o && onParameter(o.value)}
          />
          <Label labelFor="warrant-value">
            {map.label}: {map.meaning}
          </Label>
          <Range
            id="warrant-range"
            aria-labelledby="warrant-value"
            min={map.lo}
            max={map.hi}
            step={map.step}
            value={at ? Number(text) : map.proposed}
            onChange={(v: number) => onChange(String(Math.round(v * 1000) / 1000))}
          />
          <Inline space="space.100" alignBlock="center" shouldWrap rowSpace="space.100">
            <Textfield
              id="warrant-value"
              name="value"
              type="number"
              width="xsmall"
              value={text}
              onChange={(e) => onChange(String(e.target.value ?? ''))}
            />
            {canSave && (
              <Button appearance="primary" onClick={onSave} isDisabled={busy || !isDraft}>
                Save as revision {nextRevision}
              </Button>
            )}
            <Button onClick={onReset} isDisabled={busy || text === String(map.proposed)}>
              Back to {map.proposed} {map.unit}
            </Button>
            <AskRovo
              prompt={
                isDraft
                  ? `What happens to ${updateId} if the ${map.label.toLowerCase()} is ${text} ${map.unit}?`
                  : `Which braking tests still need runs for ${updateId}, and why?`
              }
            >
              Ask the Warrant agent
            </AskRovo>
          </Inline>
          {!at && (
            <Text>
              Enter a value between {map.lo} and {map.hi} {map.unit}.
            </Text>
          )}
          {isDraft && (
            <Text>
              {plain ? `${plain} ` : ''}
              {lost > 0 ? `${tests(lost)} would stop counting. ` : ''}
              {gained > 0 ? `${tests(gained)} would count again. ` : ''}
              <Strong>Nothing is saved yet.</Strong>
            </Text>
          )}
        </Stack>
      </Box>
      <Box xcss={right}>
        <Stack space="space.050">
          <Heading size="small">Every test at every {map.label.toLowerCase()}</Heading>
          <Text>Press a column to try its value. {map.fewestText}</Text>
          <ValueGrid map={map} at={at} labels={labels} onPick={(v) => onChange(String(Math.round(v * 1000) / 1000))} />
        </Stack>
      </Box>
    </Inline>
  );
}
