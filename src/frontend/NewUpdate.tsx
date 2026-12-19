import React, { useEffect, useState } from 'react';
import {
  Button,
  HelperMessage,
  Inline,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Textfield,
} from '@forge/react';
import type { ApprovalView } from '../view/approval-view';
import { api, failed, message, type ApprovalSummary } from './api';

/** A change to the approved software, assessed against the approval it belongs to. */
export function NewUpdate({
  approvalId: initial,
  spaceId,
  onClose,
  onCreated,
}: {
  /** The approval to start with. */
  approvalId: string;
  spaceId: string | null;
  onClose: () => void;
  onCreated: (updateId: string) => void;
}) {
  const [approvals, setApprovals] = useState<ApprovalSummary[]>([]);
  const [approvalId, setApprovalId] = useState(initial);
  const [approval, setApproval] = useState<ApprovalView | null>(null);
  const [title, setTitle] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [components, setComponents] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listApprovals()
      .then((r) => !failed(r) && setApprovals(r.approvals))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    let current = true;
    setApproval(null);
    setEdits({});
    setComponents({});
    setError(null);
    api
      .getApproval(approvalId)
      .then((r) => {
        if (!current) return;
        if (failed(r)) setError(r.error);
        else setApproval(r.approval);
      })
      .catch((e: unknown) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [approvalId]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.createUpdate({ approvalId, title, edits, components, retryOf: pending, spaceId });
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

  const options = approvals.map((a) => ({ label: a.issueKey ? `${a.id} · ${a.name}` : a.name, value: a.id }));
  return (
    <Modal onClose={onClose} width="medium" label="Assess a change">
      <ModalHeader>
        <ModalTitle>Assess a change</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.150">
          <Text>
            Change any value or component of the approved software. Warrant creates a Jira work item for the update and decides
            every case against the approval's runs.
          </Text>
          {options.length > 1 && (
            <Stack space="space.050">
              <Label labelFor="new-update-approval">Approval</Label>
              <Select
                inputId="new-update-approval"
                options={options}
                value={options.find((o) => o.value === approvalId)}
                onChange={(o: { value: string } | null) => o && setApprovalId(o.value)}
              />
            </Stack>
          )}
          <Stack space="space.050">
            <Label labelFor="new-update-title">What is the update for? (optional)</Label>
            <Textfield
              id="new-update-title"
              name="title"
              placeholder="Earlier collision warning"
              value={title}
              onChange={(e) => setTitle(String(e.target.value ?? ''))}
            />
          </Stack>
          {!approval && !error && (
            <Inline space="space.100" alignBlock="center">
              <Spinner size="small" label="Reading the approved software" />
              <Text>Reading the approved software…</Text>
            </Inline>
          )}
          {approval?.values.map((v) => (
            <Stack key={v.key} space="space.050">
              <Label labelFor={`new-${v.key}`}>{v.unit ? `${v.label} (${v.unit})` : v.label}</Label>
              <Textfield
                id={`new-${v.key}`}
                name={v.key}
                type="number"
                width="small"
                value={edits[v.key] ?? String(v.approved)}
                onChange={(e) => setEdits({ ...edits, [v.key]: String(e.target.value ?? '') })}
              />
              <HelperMessage>
                {`The ${v.meaning}. Approved: ${v.approved} ${v.unit}. Affects ${v.affects}.`}
              </HelperMessage>
            </Stack>
          ))}
          {approval?.components.map((c) => (
            <Stack key={c.key} space="space.050">
              <Label labelFor={`new-${c.key}`}>{`${c.label} version`}</Label>
              <Textfield
                id={`new-${c.key}`}
                name={c.key}
                width="small"
                value={components[c.key] ?? c.approved}
                onChange={(e) => setComponents({ ...components, [c.key]: String(e.target.value ?? '') })}
              />
              <HelperMessage>{`Approved: ${c.approved}. Affects ${c.affects}; no assumption covers a new version.`}</HelperMessage>
            </Stack>
          ))}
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
        <Button appearance="primary" onClick={() => void create()} isDisabled={busy || !approval}>
          {busy ? 'Creating…' : pending ? 'Try again' : 'Create update'}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
