// "Assess braking tests" in the menu of any work item: reads the change out of it, shows the
// answer, and tracks that same work item once the user wants it.

import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Button, ButtonGroup, Heading, Label, SectionMessage, Select, Spinner, Stack, Text, useProductContext } from '@forge/react';
import { router, view } from '@forge/bridge';
import type { WorkItemReading } from '../updates/work-item';
import type { ApprovalView } from '../view/approval-view';
import { api, failed, message, type ApprovalSummary, type ChangeEdits } from './api';
import { ChangeFields, ReadFrom, TrialAnswer, UnclearChecked, editsOf, useTrial } from './ChangeForm';

function App() {
  const project = (useProductContext()?.extension as { project?: { key?: string } } | undefined)?.project?.key;
  const [reading, setReading] = useState<WorkItemReading | null>(null);
  const [approvals, setApprovals] = useState<ApprovalSummary[]>([]);
  const [unlisted, setUnlisted] = useState(false);
  const [approval, setApproval] = useState<ApprovalView | null>(null);
  const [change, setChange] = useState<ChangeEdits | null>(null);
  const [editing, setEditing] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const { trial, fleet, risks, problem, busy: deciding } = useTrial(made ? null : change);

  const read = useCallback(async (approvalId?: string) => {
    setError(null);
    setReading(null);
    setApproval(null);
    setChange(null);
    try {
      const r = await api.readWorkItem(approvalId ? { approvalId } : {});
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setReading(r);
      setChecked(false);
      if (r.tracked) return;
      setChange(editsOf(r.approvalId, r.read));
      setEditing(r.read.changes.length === 0 || r.read.unclear.length > 0);
      const a = await api.getApproval(r.approvalId);
      if (failed(a)) setError(a.error);
      else setApproval(a.approval);
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    void read();
    api
      .listApprovals()
      .then((r) => (failed(r) ? setUnlisted(true) : setApprovals(r.approvals)))
      .catch(() => setUnlisted(true));
  }, [read]);

  const open = (updateId: string) =>
    project
      ? router.navigate({ target: 'module', moduleKey: 'warrant-project-page', projectKey: project, path: `?update=${updateId}` })
      : view.close();

  const track = async () => {
    if (!change) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.trackWorkItem(change);
      if (r.ok) setMade(r.updateId);
      else setError(r.error);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const tracked = reading?.tracked;
  const options = approvals.map((a) => ({ label: a.issueKey ? `${a.id} · ${a.name}` : a.name, value: a.id }));
  return (
    <Stack space="space.200">
      <Heading size="medium">Which braking tests still count after this change?</Heading>
      {error && (
        <SectionMessage appearance="error" title="That did not work">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {!reading && !error && (
        <Stack space="space.100" alignInline="start">
          <Spinner size="small" label="Reading the work item" />
          <Text>Reading the work item…</Text>
        </Stack>
      )}
      {reading && tracked && (
        <Stack space="space.100" alignInline="start">
          <Text>
            {tracked.kind === 'approval'
              ? `${reading.issue.key} holds approval ${tracked.approvalId}. Open a change request instead.`
              : tracked.kind === 'task'
                ? `${reading.issue.key} is a re-test task of ${tracked.updateId}.`
                : `${reading.issue.key} is already assessed as ${tracked.updateId}.`}
          </Text>
          {tracked.kind !== 'approval' && <Button onClick={() => void open(tracked.updateId)}>Open {tracked.updateId} in Warrant</Button>}
        </Stack>
      )}
      {made && reading && (
        <SectionMessage appearance="success" title={`${reading.issue.key} is now tracked as ${made}`}>
          <Text>The Warrant panel on this work item shows its state. Create the re-test tasks and save the assessment in Warrant.</Text>
          <Button appearance="primary" onClick={() => void open(made)}>
            Open {made} in Warrant
          </Button>
        </SectionMessage>
      )}
      {reading && !tracked && !made && (
        <Stack space="space.200">
          {unlisted && <Text>The other approvals could not be loaded. Close this window and open it again to choose one.</Text>}
          {options.length > 1 && (
            <Stack space="space.050">
              <Label labelFor="assess-approval">Approval the car has</Label>
              <Select
                inputId="assess-approval"
                options={options}
                value={options.find((o) => o.value === reading.approvalId)}
                onChange={(o: { value: string } | null) => o && void read(o.value)}
              />
            </Stack>
          )}
          <ReadFrom read={reading.read} issueKey={reading.issue.key} />
          {change && Object.keys(change.edits).length + Object.keys(change.components).length > 0 && (
            <>
              <TrialAnswer trial={trial} fleet={fleet} risks={risks} busy={deciding} />
              {problem && <Text>{problem}</Text>}
            </>
          )}
          {editing && approval && change && <ChangeFields approval={approval} change={change} onChange={setChange} prefix="assess" />}
          <UnclearChecked read={reading.read} checked={checked} onChange={setChecked} />
          <ButtonGroup label="What to do with the answer">
            <Button appearance="primary" onClick={() => void track()} isDisabled={busy || deciding || !trial || !reading.canEdit || (reading.read.unclear.length > 0 && !checked)}>
              {busy ? 'Saving…' : `Track ${reading.issue.key} in Warrant`}
            </Button>
            {!editing && <Button onClick={() => setEditing(true)}>Correct the values</Button>}
          </ButtonGroup>
          <Text>
            {reading.canEdit
              ? `Tracking makes ${reading.issue.key} the work item of the update. Its text stays as it is.`
              : `Only people who can edit ${reading.issue.key} can have it tracked.`}
          </Text>
        </Stack>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
