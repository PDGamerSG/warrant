import React, { useEffect, useState } from 'react';
import { SectionMessage, SectionMessageAction, Stack, Text } from '@forge/react';
import type { ReleaseRisk } from '../updates/release';
import { api, failed } from './api';

/** Other updates that cost evidence when they ship with this one. Shows nothing while there are none. */
export function ReleaseRisks({ updateId, version, onRelease }: { updateId: string; version: string; onRelease: (updateIds: string[]) => void }) {
  const [risks, setRisks] = useState<ReleaseRisk[]>([]);

  useEffect(() => {
    let current = true;
    setRisks([]);
    // A hint beside the answer: when it cannot be read, the page works without it.
    api
      .getReleaseRisks(updateId)
      .then((r) => current && !failed(r) && setRisks(r.risks))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [updateId, version]);

  const [first] = risks;
  if (!first) return null;
  return (
    <SectionMessage
      appearance="warning"
      title={risks.length === 1 ? `${updateId} and ${first.updateId} do not go into one release as they are` : 'Other updates do not go into one release with this one as they are'}
    >
      <Stack space="space.050">
        {risks.slice(0, 3).map((r) => (
          <Text key={r.updateId}>
            {'conflict' in r
              ? `With ${r.updateId}: the updates contradict each other. ${r.conflict}.`
              : `With ${r.updateId}: ${r.kept} of ${r.total} cases keep their evidence and ${r.runsNeeded} new runs are needed. ${r.lost} ${r.lost === 1 ? 'case keeps its' : 'cases keep their'} evidence only while the updates ship apart.`}
          </Text>
        ))}
        {risks.length > 3 && <Text>And {risks.length - 3} more. See All updates.</Text>}
      </Stack>
      <SectionMessageAction onClick={() => onRelease([updateId, first.updateId])}>{`Check a release with ${first.updateId}`}</SectionMessageAction>
    </SectionMessage>
  );
}
