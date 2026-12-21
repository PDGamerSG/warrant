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
import type { WorkItemReading } from '../updates/work-item';
import type { ApprovalView } from '../view/approval-view';
import { api, failed, message, type ApprovalSummary, type ChangeEdits } from './api';
import { ChangeFields, ReadFrom, TrialAnswer, UnclearChecked, editsOf, useTrial } from './ChangeForm';

const nothing = (approvalId: string): ChangeEdits => ({ approvalId, edits: {}, components: {} });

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
  const [unlisted, setUnlisted] = useState(false);
  const [approval, setApproval] = useState<ApprovalView | null>(null);
  const [change, setChange] = useState<ChangeEdits>(nothing(initial));
  const [title, setTitle] = useState('');
  const [workItem, setWorkItem] = useState('');
  const [reading, setReading] = useState<WorkItemReading | null>(null);
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState<'reading' | 'creating' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { approvalId } = change;
  const changed = approval
    ? approval.values.some((v) => change.edits[v.key] !== undefined && Number(change.edits[v.key]) !== v.approved) ||
      approval.components.some((c) => change.components[c.key] !== undefined && change.components[c.key] !== c.approved)
    : false;
  const { trial, fleet, risks, problem, busy: deciding } = useTrial(changed ? change : null);

  useEffect(() => {
    api
      .listApprovals()
      .then((r) => (failed(r) ? setUnlisted(true) : setApprovals(r.approvals)))
      .catch(() => setUnlisted(true));
  }, []);
  useEffect(() => {
    let current = true;
    setApproval(null);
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

  const read = async () => {
    setBusy('reading');
    setError(null);
    setReading(null);
    try {
      const r = await api.readWorkItem({ workItem });
      if (!r.ok) setError(r.error);
      else if (r.tracked) {
        setError(
          r.tracked.kind === 'approval'
            ? `${r.issue.key} holds approval ${r.tracked.approvalId}.`
            : `${r.issue.key} already belongs to ${r.tracked.updateId}.`,
        );
      } else if (!r.canEdit) setError(`Only people who can edit ${r.issue.key} can have it assessed.`);
      else {
        setReading(r);
        setChecked(false);
        setChange(editsOf(r.approvalId, r.read));
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    setBusy('creating');
    setError(null);
    try {
      const result = reading
        ? await api.trackWorkItem({ ...change, workItem: reading.issue.key })
        : await api.createUpdate({ ...change, title, retryOf: pending, spaceId });
      if (result.ok) onCreated(result.updateId);
      else {
        setError(result.error);
        setPending('pending' in result && typeof result.pending === 'string' ? result.pending : null);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const answer = changed && (
    <>
      <TrialAnswer trial={trial} fleet={fleet} risks={risks} busy={deciding} />
      {problem && <Text>{problem}</Text>}
    </>
  );
  const options = approvals.map((a) => ({ label: a.issueKey ? `${a.id} · ${a.name}` : a.name, value: a.id }));
  return (
    <Modal onClose={onClose} width="large" label="Assess a change">
      <ModalHeader>
        <ModalTitle>Assess a change</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <Text>Change any value or component of the approved software. The answer appears before anything is saved.</Text>
          <Stack space="space.050">
            <Label labelFor="new-update-work-item">Is the change already in a Jira work item? (optional)</Label>
            <Inline space="space.100" alignBlock="center">
              <Textfield
                id="new-update-work-item"
                name="work-item"
                placeholder="ABC-12"
                width="small"
                value={workItem}
                onChange={(e) => setWorkItem(String(e.target.value ?? ''))}
              />
              <Button onClick={() => void read()} isDisabled={busy !== null || workItem.trim() === ''}>
                {busy === 'reading' ? 'Reading…' : 'Read the change'}
              </Button>
            </Inline>
            <HelperMessage>Warrant reads the values from its title, description and comments, and tracks that work item instead of creating a new one.</HelperMessage>
          </Stack>
          {reading && <ReadFrom read={reading.read} issueKey={reading.issue.key} />}
          {unlisted && <Text>The other approvals could not be loaded. Close this window and open it again to choose one.</Text>}
          {options.length > 1 && (
            <Stack space="space.050">
              <Label labelFor="new-update-approval">Approval</Label>
              <Select
                inputId="new-update-approval"
                options={options}
                value={options.find((o) => o.value === approvalId)}
                onChange={(o: { value: string } | null) => o && o.value !== approvalId && setChange(nothing(o.value))}
              />
            </Stack>
          )}
          {/* Read from a work item, the answer is what the person came for. Typed in, it follows the fields. */}
          {reading && answer}
          {!reading && (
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
          )}
          {!approval && !error && (
            <Inline space="space.100" alignBlock="center">
              <Spinner size="small" label="Reading the approved software" />
              <Text>Reading the approved software…</Text>
            </Inline>
          )}
          {approval && <ChangeFields approval={approval} change={change} onChange={setChange} prefix="new" />}
          {!reading && answer}
          {reading && <UnclearChecked read={reading.read} checked={checked} onChange={setChecked} />}
          {error && (
            <SectionMessage appearance={pending ? 'warning' : 'error'} title={pending ? 'Waiting for Jira' : 'That did not work'}>
              <Text>{error}</Text>
            </SectionMessage>
          )}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>
          Cancel
        </Button>
        <Button appearance="primary" onClick={() => void create()} isDisabled={busy !== null || deciding || !approval || !changed || (reading !== null && reading.read.unclear.length > 0 && !checked)}>
          {busy === 'creating' ? 'Creating…' : pending ? 'Try again' : reading ? `Track ${reading.issue.key}` : 'Create update'}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
