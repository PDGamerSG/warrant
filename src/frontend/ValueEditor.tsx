import React from 'react';
import { Box, Button, Heading, Inline, Label, Range, Select, Stack, StackBarChart, Strong, Text, Textfield, xcss } from '@forge/react';
import type { MapRange, MapView } from '../view/map-view';
import { AskRovo } from './AskRovo';

const half = xcss({ width: '49%', minWidth: '440px' });

const keeps = (state: string) => state.startsWith('carried-forward');
const cases = (n: number) => `${n} ${n === 1 ? 'case' : 'cases'}`;

/** Tries a value: the verdict, the cases and the chart follow without a server call. */
export function ValueEditor({
  updateId,
  maps,
  map,
  text,
  at,
  saved,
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
  const options = maps.map((m) => ({ label: m.label, value: m.parameter }));

  return (
    <Inline space="space.200" alignBlock="start" shouldWrap rowSpace="space.200">
      <Box xcss={half}>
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
            {map.label}, in {map.unit === 's' ? 'seconds' : map.unit}: the {map.meaning}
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
                  : `Which braking cases still need runs for ${updateId}, and why?`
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
              {lost > 0 ? `${cases(lost)} would lose ${lost === 1 ? 'its' : 'their'} evidence. ` : ''}
              {gained > 0 ? `${cases(gained)} would gain evidence. ` : ''}
              <Strong>Nothing is saved yet.</Strong>
            </Text>
          )}
        </Stack>
      </Box>
      <Box xcss={half}>
        <Stack space="space.050">
          <Heading size="small">What each {map.label.toLowerCase()} keeps</Heading>
          {map.fewestText && <Text>{map.fewestText}</Text>}
          <StackBarChart
            data={map.chart}
            xAccessor="range"
            yAccessor="cases"
            colorAccessor="state"
            height={230}
            hideMenu
            showBorder={false}
            colorPalette={[
              { key: 'Keeps evidence', value: '#4BCE97' },
              { key: 'Needs new runs', value: '#F5CD47' },
              { key: 'On hold', value: '#F87168' },
            ]}
          />
        </Stack>
      </Box>
    </Inline>
  );
}
