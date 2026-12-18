import React, { useState } from 'react';
import {
  Button,
  Code,
  Heading,
  Inline,
  Label,
  Lozenge,
  RadioGroup,
  SectionMessage,
  Select,
  Stack,
  Strong,
  Text,
  TextArea,
  Textfield,
  User,
} from '@forge/react';
import { AUTHORITY_LABEL, type RecordView } from '../records/record-labels';
import { AUTHORITY_STATUSES, type AssessmentAnswers, type AuthorityStatus, type YesNo } from '../records/types';
import { api, message, type UpdateReview } from './api';

type Draft = Omit<AssessmentAnswers, 'affectsType' | 'approvalSought'> & {
  affectsType: YesNo | null;
  approvalSought: YesNo | null;
};

const EMPTY: Draft = {
  otherSystems: '',
  affectsType: null,
  approvalSought: null,
  rationale: '',
  authorityStatus: 'not-notified',
  authorityReference: '',
};

const AUTHORITY_OPTIONS = AUTHORITY_STATUSES.map((value) => ({ value, label: AUTHORITY_LABEL[value] }));

const yesNo = (yes: string, no: string) => [
  { label: yes, value: 'yes' },
  { label: no, value: 'no' },
];

const STATUS_APPEARANCE = { current: 'success', 'out-of-date': 'warning', superseded: 'neutral' } as const;
const STATUS_LABEL = { current: 'Current', 'out-of-date': 'Out of date', superseded: 'Superseded' } as const;

function RecordCard({ record }: { record: RecordView }) {
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Strong>{record.id}</Strong>
        <Lozenge appearance={STATUS_APPEARANCE[record.status]}>{STATUS_LABEL[record.status]}</Lozenge>
        <Text>{record.statusText}</Text>
      </Inline>
      <Text>
        Scope: {record.scope.approval}, RXSWIN {record.scope.rxswin}. {record.scope.changes.join('; ')}. Also considered:{' '}
        {record.scope.otherSystems}
      </Text>
      <Text>
        Evidence: {record.summary}, revision {record.revision}.
      </Text>
      <Text>
        Notification: {record.notification.affectsType ? 'affects the approved type' : 'no effect on the approved type'};
        approval {record.notification.approvalSought ? 'sought' : 'not sought'}. {record.notification.rationale}
      </Text>
      <Text>
        Authority: {record.authority.label}
        {record.authority.reference ? ` (${record.authority.reference})` : ''}
      </Text>
      {record.attention && (
        <SectionMessage appearance="warning" title="Open point">
          <Text>{record.attention}</Text>
        </SectionMessage>
      )}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text>Saved {record.savedAt.slice(0, 16).replace('T', ' ')} UTC by</Text>
        <User accountId={record.reviewer} />
      </Inline>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text>SHA-256</Text>
        <Code>{record.digest}</Code>
        <Lozenge appearance={record.digestVerified ? 'success' : 'danger'}>
          {record.digestVerified ? 'Matches the snapshot' : 'Does not match'}
        </Lozenge>
      </Inline>
    </Stack>
  );
}

export function Assessment({
  review,
  updateId,
  onSaved,
}: {
  review: UpdateReview;
  updateId: string;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const latest = review.records[0];

  const save = async () => {
    if (review.revision === undefined || review.evidence === undefined) return;
    if (!draft.affectsType || !draft.approvalSought) {
      setError('Answer both notification questions.');
      return;
    }
    setBusy(true);
    setError(null);
    setSavedId(null);
    try {
      const answers = { ...draft, affectsType: draft.affectsType, approvalSought: draft.approvalSought };
      const result = await api.saveAssessment(updateId, review.revision, review.evidence, answers);
      if (result.ok) {
        setSavedId(result.id);
        setDraft(EMPTY);
        await onSaved();
      } else {
        setError(result.error);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const supported = review.view.rows.filter((r) => r.state.startsWith('carried-forward')).length;

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">Manufacturer's assessment for UN R156</Heading>
        <Text>
          For every software update, UN R156 7.1.1.9 (b) asks whether test results no longer cover the vehicle. Saving
          freezes the answer with a digest. A saved assessment never changes; a new one supersedes it.
        </Text>
      </Stack>

      {savedId && (
        <SectionMessage appearance="success" title={`Saved as ${savedId}`}>
          <Text>The snapshot and its digest are below.</Text>
        </SectionMessage>
      )}

      {review.canEdit ? (
        <Stack space="space.200">
          <Stack space="space.050">
            <Heading size="xsmall">1. Scope</Heading>
            <Text>
              From the declared dependencies: UN R152, {review.view.noImpactIdentified ? 'no AEB input changed' : 'AEB inputs changed'}.{' '}
              {[...review.view.changes, ...review.view.componentChanges].map((c) => `${c.key}: ${c.from} to ${c.to}`).join('; ')}.
            </Text>
            <Label labelFor="warrant-scope">What else did you consider outside the ten modeled cases?</Label>
            <TextArea
              id="warrant-scope"
              name="otherSystems"
              minimumRows={2}
              maxLength={2000}
              placeholder="Other approvals, systems and SUMS record references"
              value={draft.otherSystems}
              onChange={(e) => set({ otherSystems: e.target.value })}
            />
          </Stack>

          <Stack space="space.050">
            <Heading size="xsmall">2. Evidence</Heading>
            <Text>
              Frozen from revision {review.revision}: {supported} of {review.view.rows.length} modeled cases supported,{' '}
              {review.newRunsNeeded} new runs needed. The engine answers this one; you cannot edit it.
            </Text>
          </Stack>

          <Stack space="space.050">
            <Heading size="xsmall">3. Notification</Heading>
            <RadioGroup
              name="affectsType"
              options={yesNo(
                "Affects the approved type's performance or documentation",
                "Does not affect the approved type's performance or documentation",
              )}
              value={draft.affectsType ?? undefined}
              onChange={(e) => set({ affectsType: e.target.value as YesNo })}
            />
            <RadioGroup
              name="approvalSought"
              options={yesNo('Approval was sought', 'Approval was not sought')}
              value={draft.approvalSought ?? undefined}
              onChange={(e) => set({ approvalSought: e.target.value as YesNo })}
            />
            <Label labelFor="warrant-rationale">Why</Label>
            <TextArea
              id="warrant-rationale"
              name="rationale"
              minimumRows={2}
              maxLength={2000}
              value={draft.rationale}
              onChange={(e) => set({ rationale: e.target.value })}
            />
          </Stack>

          <Stack space="space.050">
            <Heading size="xsmall">4. Authority status</Heading>
            <Label labelFor="warrant-authority">What the approval authority answered</Label>
            <Select
              inputId="warrant-authority"
              options={AUTHORITY_OPTIONS}
              value={AUTHORITY_OPTIONS.find((o) => o.value === draft.authorityStatus)}
              onChange={(o: { value: AuthorityStatus } | null) => o && set({ authorityStatus: o.value })}
            />
            <Label labelFor="warrant-reference">Reference of the authority's document</Label>
            <Textfield
              id="warrant-reference"
              name="authorityReference"
              value={draft.authorityReference}
              onChange={(e) => set({ authorityReference: String(e.target.value ?? '') })}
            />
          </Stack>

          <Inline space="space.100">
            <Button appearance="primary" onClick={() => void save()} isDisabled={busy}>
              {busy ? 'Saving…' : latest ? `Save assessment, superseding ${latest.id}` : 'Save assessment'}
            </Button>
          </Inline>
          {error && (
            <SectionMessage appearance="error" title="Not saved">
              <Text>{error}</Text>
            </SectionMessage>
          )}
        </Stack>
      ) : (
        <Text>Only people who can edit {review.issueKey} can assess this update.</Text>
      )}

      <Stack space="space.200">
        <Heading size="small">Saved assessments</Heading>
        {review.records.length === 0 ? (
          <Text>None yet.</Text>
        ) : (
          review.records.map((r) => <RecordCard key={r.id} record={r} />)
        )}
      </Stack>
    </Stack>
  );
}
