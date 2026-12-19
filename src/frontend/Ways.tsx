import React from 'react';
import { Heading, List, ListItem, SectionMessage, Stack, Text } from '@forge/react';
import type { WaysView } from '../view/ways-view';

const runs = (n: number) => `${n} ${n === 1 ? 'run' : 'runs'}`;

/** What would save test runs. Shows nothing where only driving helps. */
export function Ways({ ways, runs: needed }: { ways: WaysView; runs: number }) {
  if (ways.studies.length === 0 && ways.without.length === 0) return null;
  const left = (n: number) => (n === 0 ? 'No new run is left then' : `${runs(n)} ${n === 1 ? 'is' : 'are'} left then`);
  return (
    <Stack space="space.100">
      <Heading size="small">What would save runs</Heading>
      {ways.studies.map((s) => (
        <SectionMessage key={s.parameter} appearance="information" title={`One study of ${s.label.toLowerCase()} could save ${runs(s.runsSaved)}`}>
          <Text>
            It would have to cover {s.range} for {s.cases.length === 1 ? 'this case' : `these ${s.cases.length} cases`}, with every other braking value as
            approved. {left(needed - s.runsSaved)}, if its result lets you add the assumption.
          </Text>
          <List type="unordered">
            {s.cases.map((c) => (
              <ListItem key={c}>{c}</ListItem>
            ))}
          </List>
        </SectionMessage>
      ))}
      {ways.without.map((w) => (
        <Text key={w.label}>
          Without the change to {w.label.toLowerCase()}, the update needs {w.runsNeeded === 0 ? 'no new runs' : runs(w.runsNeeded)} instead of {needed}.
        </Text>
      ))}
      <Text>These are counts of test work. They do not say what is right for the vehicle.</Text>
    </Stack>
  );
}
