import React, { useEffect, useState } from 'react';
import { SectionMessage, SectionMessageAction, Stack, Text } from '@forge/react';
import type { FleetRow } from '../updates/fleet';
import type { ReleaseRisk } from '../updates/release';
import { api, failed } from './api';
import { Fleet } from './Fleet';

/** What one update means next to the others: in one release with them, and on the other vehicles. */
export function Surroundings({
  updateId,
  version,
  spaceId,
  onRelease,
  onCreated,
}: {
  updateId: string;
  version: string;
  spaceId: string | null;
  onRelease: (updateIds: string[]) => void;
  onCreated: (updateId: string) => void;
}) {
  const [risks, setRisks] = useState<ReleaseRisk[]>([]);
  const [fleet, setFleet] = useState<FleetRow[]>([]);

  useEffect(() => {
    let current = true;
    setRisks([]);
    setFleet([]);
    // Hints beside the answer: when they cannot be read, the page works without them.
    api
      .getSurroundings(updateId)
      .then((r) => {
        if (!current || failed(r)) return;
        setRisks(r.risks);
        setFleet(r.fleet);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [updateId, version]);

  const [first] = risks;
  // Where nothing of the change exists on another vehicle, there is nothing to look at.
  const vehicles = fleet.filter((r) => r.found !== 'not-there');
  return (
    <>
      {first && (
        <SectionMessage
          appearance="warning"
          title={risks.length === 1 ? `${updateId} and ${first.updateId} do not fit into one release as they are` : 'Other updates do not fit into one release with this one as they are'}
        >
          <Stack space="space.050">
            {risks.slice(0, 3).map((r) => (
              <Text key={r.updateId}>
                {'conflict' in r
                  ? `With ${r.updateId}: the updates contradict each other. ${r.conflict}.`
                  : `With ${r.updateId}: ${r.kept} of ${r.total} tests still count and ${r.runsNeeded} new runs are needed. ${r.lost} ${r.lost === 1 ? 'test counts' : 'tests count'} only while the updates ship apart.`}
              </Text>
            ))}
            {risks.length > 3 && <Text>And {risks.length - 3} more. See All updates.</Text>}
          </Stack>
          <SectionMessageAction onClick={() => onRelease([updateId, first.updateId])}>{`Check a release with ${first.updateId}`}</SectionMessageAction>
        </SectionMessage>
      )}
      <Fleet rows={vehicles} spaceId={spaceId} onCreated={onCreated} />
    </>
  );
}
