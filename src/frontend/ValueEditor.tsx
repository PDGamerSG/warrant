import React from 'react';
import { Button, Inline, Label, Range, Stack, Strong, Text, Textfield } from '@forge/react';
import type { MapRange, MapView } from '../view/map-view';

const isSupported = (state: string) => state.startsWith('carried-forward');

/** Moves the proposed value; the case table follows without a server call. */
export function ValueEditor({
  map,
  text,
  at,
  saved,
  nextRevision,
  canSave,
  busy,
  onChange,
  onSave,
  onReset,
}: {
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
  onChange: (text: string) => void;
  onSave: () => void;
  onReset: () => void;
}) {
  const isDraft = at !== undefined && Number(text) !== map.proposed;
  const lost = at && saved
    ? Object.keys(saved.cases).filter((id) => isSupported(saved.cases[id]!.state) && !isSupported(at.cases[id]!.state)).length
    : 0;
  const gained = at && saved
    ? Object.keys(saved.cases).filter((id) => !isSupported(saved.cases[id]!.state) && isSupported(at.cases[id]!.state)).length
    : 0;

  return (
    <Stack space="space.100">
      <Label labelFor="warrant-value">
        Proposed {map.parameter} ({map.unit})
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
      <Inline space="space.100" alignBlock="center" shouldWrap>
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
      </Inline>
      {!at && (
        <Text>
          Enter a value between {map.lo} and {map.hi} {map.unit}.
        </Text>
      )}
      {isDraft && at && (
        <Text>
          <Strong>
            At {text} {map.unit}: {at.supported} of 10 cases supported, {at.runsNeeded} new runs needed.
          </Strong>{' '}
          {lost > 0 ? `${lost} ${lost === 1 ? 'case loses its' : 'cases lose their'} evidence. ` : ''}
          {gained > 0 ? `${gained} ${gained === 1 ? 'case gains' : 'cases gain'} evidence. ` : ''}
          Nothing is saved yet.
        </Text>
      )}
    </Stack>
  );
}
