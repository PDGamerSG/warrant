import React, { useState } from 'react';
import {
  Button,
  HelperMessage,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  SectionMessage,
  Stack,
  Text,
  Textfield,
} from '@forge/react';
import type { MapView } from '../view/map-view';
import { api, message } from './api';

/** A change the sample does not contain, assessed against the same approval. */
export function NewUpdate({
  values,
  controller,
  spaceId,
  onClose,
  onCreated,
}: {
  /** The values that can change, with the approved value in `current`. */
  values: MapView[];
  /** Version of the approved braking controller. */
  controller: string;
  spaceId: string | null;
  onClose: () => void;
  onCreated: (updateId: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(controller);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.createUpdate(title, edits, version, pending, spaceId);
      if (result.ok) onCreated(result.updateId);
      else {
        setError(result.error);
        setPending(result.pending ?? null);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} width="medium" label="Assess another change">
      <ModalHeader>
        <ModalTitle>Assess another change</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.150">
          <Text>
            Change any braking value of the approved software. Warrant creates a Jira work item for the update and decides
            the ten cases against the same approval runs.
          </Text>
          <Stack space="space.050">
            <Label labelFor="new-update-title">What is the update for?</Label>
            <Textfield
              id="new-update-title"
              name="title"
              placeholder="Earlier collision warning"
              value={title}
              onChange={(e) => setTitle(String(e.target.value ?? ''))}
            />
          </Stack>
          {values.map((v) => (
            <Stack key={v.parameter} space="space.050">
              <Label labelFor={`new-${v.parameter}`}>
                {v.label} ({v.unit})
              </Label>
              <Textfield
                id={`new-${v.parameter}`}
                name={v.parameter}
                type="number"
                width="small"
                value={edits[v.parameter] ?? String(v.current ?? '')}
                onChange={(e) => setEdits({ ...edits, [v.parameter]: String(e.target.value ?? '') })}
              />
              <HelperMessage>
                The {v.meaning}. Approved: {v.current} {v.unit}.
              </HelperMessage>
            </Stack>
          ))}
          <Stack space="space.050">
            <Label labelFor="new-controller">Braking controller version</Label>
            <Textfield
              id="new-controller"
              name="controller"
              width="small"
              value={version}
              onChange={(e) => setVersion(String(e.target.value ?? ''))}
            />
            <HelperMessage>Approved: {controller}. A new version means every case needs new runs.</HelperMessage>
          </Stack>
          {error && (
            <SectionMessage appearance={pending ? 'warning' : 'error'} title={pending ? 'Waiting for Jira' : 'Not created'}>
              <Text>{error}</Text>
            </SectionMessage>
          )}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>
          Cancel
        </Button>
        <Button appearance="primary" onClick={() => void create()} isDisabled={busy}>
          {busy ? 'Creating…' : pending ? 'Try again' : 'Create update'}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
