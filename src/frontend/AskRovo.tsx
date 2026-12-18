import React, { useEffect, useState } from 'react';
import { Button } from '@forge/react';
import { rovo } from '@forge/bridge';

/** Opens the Warrant agent with a question. Shows nothing where Rovo is off. */
export function AskRovo({ prompt, children }: { prompt: string; children: string }) {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    rovo.isEnabled().then(setEnabled, () => setEnabled(false));
  }, []);

  if (!enabled) return null;
  return (
    <Button
      onClick={() => void rovo.open({ type: 'forge', agentName: 'Warrant', agentKey: 'warrant-agent', prompt })}
    >
      {children}
    </Button>
  );
}
