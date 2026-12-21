import React from 'react';
import { SectionMessage, SectionMessageAction, Stack, Text } from '@forge/react';
import type { ReleaseRisk } from '../updates/release';

/** Other updates that cost tests when they ship with this change. Shows nothing while there are none. */
export function ReleaseRisks({
  risks,
  name,
  onCheck,
}: {
  risks: ReleaseRisk[];
  /** The update, or "This change" before it is one. */
  name: string;
  /** Opens the release check with the other update. */
  onCheck?: (updateId: string) => void;
}) {
  const [first] = risks;
  if (!first) return null;
  return (
    <SectionMessage
      appearance="warning"
      title={risks.length === 1 ? `${name} and ${first.updateId} do not fit into one release as they are` : `${name} does not fit into one release with ${risks.length} other updates as they are`}
    >
      <Stack space="space.050">
        {risks.slice(0, 3).map((r) => (
          <Text key={r.updateId}>
            {'conflict' in r
              ? `With ${r.updateId}: the two contradict each other. ${r.conflict}.`
              : `In one car with ${r.updateId}: ${r.kept === 0 ? `none of the ${r.total}` : `only ${r.kept} of ${r.total}`} tests still ${r.kept === 1 || r.kept === 0 ? 'counts' : 'count'}, ${r.runsNeeded} new ${r.runsNeeded === 1 ? 'run' : 'runs'}. ${r.lost} ${r.lost === 1 ? 'test counts' : 'tests count'} only while the two ship apart.`}
          </Text>
        ))}
        {risks.length > 3 && <Text>And {risks.length - 3} more. See All updates.</Text>}
      </Stack>
      {onCheck && <SectionMessageAction onClick={() => onCheck(first.updateId)}>{`Check a release with ${first.updateId}`}</SectionMessageAction>}
    </SectionMessage>
  );
}
