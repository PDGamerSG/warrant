import React, { useState } from 'react';
import { Button, Inline, Label, SectionMessage, SectionMessageAction, Stack, Text, TextArea } from '@forge/react';
import type { UpdateView } from '../view/update-view';
import { api, message } from './api';

type OpenVersion = UpdateView['openVersions'][number];

/**
 * A new version of a braking component costs every test, because its number does not say what
 * changed inside. Someone who knows can say so here, under their own name.
 */
export function NewVersion({ version: v, approvalId, canState, onStated }: { version: OpenVersion; approvalId: string; canState: boolean; onStated: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [basis, setBasis] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.addStatement(approvalId, v.component, v.to, basis);
      if (r.ok) await onStated();
      else setError(r.error);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const id = `version-basis-${v.component}`;
  return (
    <SectionMessage appearance="warning" title={`What else changed in ${v.label.toLowerCase()} ${v.to}?`}>
      <Text>
        The new version number alone does not say. While nobody does, no run on {v.from} counts for {v.to}.
      </Text>
      {asking && (
        <Stack space="space.100">
          <Label labelFor={id}>
            Nothing in braking changed from {v.from} to {v.to}, except the values listed in this update. This rests on
          </Label>
          <TextArea id={id} name="basis" minimumRows={2} maxLength={1000} placeholder="Release note, or comparison of the code, and its result" value={basis} onChange={(e) => setBasis(e.target.value)} />
          <Text>It is stored with your name, counts for every update of this approval, and stands in the assessment and the dossier. It can be withdrawn, not edited.</Text>
          <Inline space="space.100">
            <Button appearance="primary" onClick={() => void state()} isDisabled={busy}>
              {busy ? 'Saving…' : 'State this in my name'}
            </Button>
            <Button appearance="subtle" onClick={() => setAsking(false)} isDisabled={busy}>
              Cancel
            </Button>
          </Inline>
          {error && <Text>{error}</Text>}
        </Stack>
      )}
      {canState && !asking && <SectionMessageAction onClick={() => setAsking(true)}>Nothing else in braking changed</SectionMessageAction>}
    </SectionMessage>
  );
}
