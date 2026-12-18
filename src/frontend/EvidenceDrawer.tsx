import React, { useEffect, useState } from 'react';
import {
  Button,
  Heading,
  Inline,
  Label,
  List,
  ListItem,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  RadioGroup,
  SectionMessage,
  Stack,
  Strong,
  Text,
  TextArea,
  User,
} from '@forge/react';
import { api } from './api';
import { STATE_APPEARANCE } from './appearance';
import type { ResolutionKind } from '../evidence/resolve';
import type { CaseDetail, DrawerEvidence, EvidenceRole } from '../view/case-detail';
import type { UpdateViewRow } from '../view/update-view';

const ROLE_TEXT: Record<EvidenceRole, string> = {
  holds: 'Holds the case',
  supports: 'Supports the case',
  considered: 'Considered',
  'set-aside': 'Set aside',
};

const ROLE_APPEARANCE: Record<EvidenceRole, 'removed' | 'success' | 'default' | 'moved'> = {
  holds: 'removed',
  supports: 'success',
  considered: 'default',
  'set-aside': 'moved',
};

function EvidenceItem({ item }: { item: DrawerEvidence }) {
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Strong>{item.ref}</Strong>
        <Lozenge appearance={ROLE_APPEARANCE[item.role]}>{ROLE_TEXT[item.role]}</Lozenge>
        <Lozenge appearance={item.passed ? 'success' : 'removed'} isBold={!item.passed}>
          {item.passed ? 'Passed' : 'Failed'}
        </Lozenge>
      </Inline>
      <Text>
        {item.kind === 'run' ? 'Run' : 'Test report'} on build {item.buildId}, {item.date}
        {item.setup ? ` · ${item.setup}` : ''}
      </Text>
      <Text>{item.note}</Text>
      {item.differences.map((d) => (
        <Text key={d.key}>
          {d.key}: {d.evidence} in this run, {d.target} on the new build
        </Text>
      ))}
      {item.checks.length > 0 && (
        <List type="unordered">
          {item.checks.map((c) => (
            <ListItem key={c.check}>
              {c.passed ? 'Pass' : 'Fail'}: {c.label}
              {c.detail ? ` (${c.detail})` : ''}
            </ListItem>
          ))}
        </List>
      )}
    </Stack>
  );
}

function ResolutionForm({
  updateId,
  runId,
  refName,
  onRecorded,
}: {
  updateId: string;
  runId: string;
  refName: string;
  onRecorded: () => Promise<void>;
}) {
  const [kind, setKind] = useState<ResolutionKind | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const record = async () => {
    if (!kind) {
      setError('Choose what kind of resolution this is.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.recordResolution(updateId, runId, kind, note);
      if (result.ok) await onRecorded();
      else setError(result.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The resolution was not saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading size="xsmall">Record a resolution for {refName}</Heading>
      <Text>
        A resolution is the reviewer's documented answer to the failed run. It releases the hold; the case is then decided
        on the remaining runs, which must still include an accepted pair. Resolutions cannot be edited.
      </Text>
      <RadioGroup
        name={`resolution-kind-${runId}`}
        options={[
          { label: 'Test-setup fault (root cause recorded with the Technical Service)', value: 'setup-fault' },
          { label: 'Accepted explanation', value: 'accepted-explanation' },
        ]}
        value={kind ?? undefined}
        onChange={(e) => setKind(e.target.value as ResolutionKind)}
      />
      <Label labelFor={`resolution-note-${runId}`}>Root cause and reference</Label>
      <TextArea
        id={`resolution-note-${runId}`}
        name="note"
        value={note}
        minimumRows={3}
        maxLength={1000}
        onChange={(e) => setNote(e.target.value)}
      />
      <Inline space="space.100">
        <Button appearance="warning" onClick={() => void record()} isDisabled={busy}>
          {busy ? 'Saving…' : 'Record resolution'}
        </Button>
      </Inline>
      {error && (
        <SectionMessage appearance="error" title="Not recorded">
          <Text>{error}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}

export function EvidenceDrawer({
  updateId,
  row,
  detail,
  canResolve,
  onClose,
  onChanged,
}: {
  updateId: string;
  row: UpdateViewRow;
  detail: CaseDetail;
  canResolve: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [recorded, setRecorded] = useState(false);
  useEffect(() => setRecorded(false), [detail.caseId]);

  return (
    <Modal onClose={onClose} width="x-large" label={`Evidence for ${detail.caseLabel}`}>
      <ModalHeader>
        <ModalTitle>Evidence: {detail.caseLabel}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={STATE_APPEARANCE[detail.state]} maxWidth={300}>
                {detail.stateLabel}
              </Lozenge>
              <Text>{row.why}</Text>
            </Inline>
            {row.nextAction && <Text>Next: {row.nextAction}</Text>}
            <Text>
              R152 paragraphs {detail.paragraphs.join(', ')} · compared with build {detail.targetBuildId}
            </Text>
          </Stack>

          {detail.restricted && (
            <SectionMessage appearance="warning" title="Evidence restricted">
              <Text>You can't open some of the evidence for this case, so Warrant shows nothing derived from it.</Text>
            </SectionMessage>
          )}

          {recorded && (
            <SectionMessage appearance="success" title="Resolution recorded">
              <Text>The case has been evaluated again on the remaining runs.</Text>
            </SectionMessage>
          )}

          {detail.thirdAttempt && (
            <SectionMessage appearance="warning" title="A run on the new build's inputs failed">
              <Text>{detail.thirdAttempt.rule}</Text>
              <Text>
                On the new build's AEB inputs: {detail.thirdAttempt.sameInputFailed} failed, {detail.thirdAttempt.sameInputPassed}{' '}
                passing.
              </Text>
            </SectionMessage>
          )}

          {canResolve &&
            detail.resolvable.map((r) => (
              <ResolutionForm
                key={r.runId}
                updateId={updateId}
                runId={r.runId}
                refName={r.ref}
                onRecorded={async () => {
                  setRecorded(true);
                  await onChanged();
                }}
              />
            ))}

          {detail.assumption && (
            <SectionMessage appearance="information" title={`Assumption used: ${detail.assumption.id}`}>
              <Text>
                {detail.assumption.parameter} anywhere in {detail.assumption.range} is interchangeable for{' '}
                {detail.assumption.caseIds.length} named cases, with every other AEB parameter at its baseline.
              </Text>
              <Text>{detail.assumption.basis}</Text>
              <Text>
                Approved {detail.assumption.approvedAt} by {detail.assumption.reviewer}.
              </Text>
            </SectionMessage>
          )}

          {!detail.restricted && (
            <Stack space="space.200">
              <Heading size="small">Runs and reports</Heading>
              {detail.evidence.length === 0 ? (
                <Text>No runs or reports exist for this case.</Text>
              ) : (
                detail.evidence.map((item) => <EvidenceItem key={item.id} item={item} />)
              )}
            </Stack>
          )}

          {!detail.restricted && (
            <Stack space="space.100">
              <Heading size="small">Resolution history</Heading>
              {detail.resolutions.length === 0 ? (
                <Text>No resolutions recorded for this case.</Text>
              ) : (
                detail.resolutions.map((r) => (
                  <Stack key={r.id} space="space.050">
                    <Text>
                      <Strong>{r.ref}</Strong> · {r.kindLabel} · {r.resolvedAt}
                    </Text>
                    <Text>{r.note}</Text>
                    <Inline space="space.050" alignBlock="center">
                      <Text>Recorded by</Text>
                      <User accountId={r.reviewer} />
                    </Inline>
                  </Stack>
                ))
              )}
            </Stack>
          )}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button onClick={onClose}>Close</Button>
      </ModalFooter>
    </Modal>
  );
}
