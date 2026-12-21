import React, { useState } from 'react';
import {
  Box,
  Button,
  Code,
  Heading,
  HelperMessage,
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
  xcss,
} from '@forge/react';
import { AUTHORITY_LABEL, CHECK_LABEL } from '../records/record-labels';
import { AUTHORITY_STATUSES, CHECK_STATUSES, type AssessmentAnswers, type AuthorityStatus, type CheckStatus, type OutsideCheck, type YesNo } from '../records/types';
import { api, message, type UpdateReview } from './api';
import { Person } from './Person';
import { SaveFile } from './SaveFile';

type YesNoKey = 'changesFunctions' | 'changesApprovalParameter' | 'changesInformationPackage' | 'affectsType' | 'approvalSought';
type Draft = Omit<AssessmentAnswers, YesNoKey | 'checks'> & Record<YesNoKey, YesNo | null> & { /** Answers by question. A missing one is still open. */ checks: Record<string, Pick<OutsideCheck, 'status' | 'reference'>> };

const EMPTY: Draft = {
  otherSystems: '',
  changesFunctions: null,
  changesApprovalParameter: null,
  changesInformationPackage: null,
  rxswinAfter: '',
  integrityReference: '',
  affectsType: null,
  approvalSought: null,
  rationale: '',
  authorityStatus: 'not-notified',
  authorityReference: '',
  checks: {},
};

/** Answers a judge can save without writing any. They describe the sample update U-102. */
const SAMPLE: Draft = {
  otherSystems: 'Sample: lane keeping was reviewed separately, SUMS record 88.',
  changesFunctions: 'no',
  changesApprovalParameter: 'yes',
  changesInformationPackage: 'yes',
  rxswinAfter: 'R152-SAMPLE-0002',
  integrityReference: 'Sample: package checksums in SUMS record 88',
  affectsType: 'yes',
  approvalSought: 'yes',
  rationale: 'Sample: the brake threshold is a value the approval rests on.',
  authorityStatus: 'notified-pending',
  authorityReference: '',
  // One is left open on purpose, so that the saved assessment shows what is missing.
  checks: { 'false-reactions': { status: 'done', reference: 'Sample: track report FR-7' } },
};

const CHECK_OPTIONS = CHECK_STATUSES.map((value) => ({ value, label: CHECK_LABEL[value] }));
const AUTHORITY_OPTIONS = AUTHORITY_STATUSES.map((value) => ({ value, label: AUTHORITY_LABEL[value] }));

/** One yes-or-no question, with the question as the group's name for screen readers. */
function Question({ name, children, value, onChange }: { name: YesNoKey; children: string; value: YesNo | null; onChange: (v: YesNo) => void }) {
  return (
    <Stack space="space.0">
      <Label id={`question-${name}`} labelFor={`question-${name}`}>
        {children}
      </Label>
      <RadioGroup
        aria-labelledby={`question-${name}`}
        name={name}
        options={[
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ]}
        value={value ?? undefined}
        onChange={(e) => onChange(e.target.value as YesNo)}
      />
    </Stack>
  );
}

const statusWidth = xcss({ width: '160px' });
const referenceWidth = xcss({ width: '360px' });

/** One thing the rules leave to a person: the answer, and the document it rests on. */
function CheckField({ question, value, onChange }: { question: UpdateReview['notDecided'][number]; value: Draft['checks'][string] | undefined; onChange: (v: Draft['checks'][string]) => void }) {
  const status = value?.status ?? 'open';
  const id = `warrant-check-${question.id.replace(/[^A-Za-z0-9]+/g, '-')}`;
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{question.title}</Label>
      <HelperMessage>{question.why}</HelperMessage>
      <Inline space="space.100" shouldWrap>
        <Box xcss={statusWidth}>
          <Select
            inputId={id}
            options={CHECK_OPTIONS}
            value={CHECK_OPTIONS.find((o) => o.value === status)}
            onChange={(o: { value: CheckStatus } | null) => o && onChange({ status: o.value, reference: value?.reference ?? '' })}
          />
        </Box>
        {status !== 'open' && (
          <Box xcss={referenceWidth}>
            <Textfield
              aria-label={`Document behind the answer for ${question.title}`}
              name={id}
              placeholder="Report or review that shows it"
              value={value?.reference ?? ''}
              onChange={(e) => onChange({ status, reference: String(e.target.value ?? '') })}
            />
          </Box>
        )}
      </Inline>
    </Stack>
  );
}

const STATUS_APPEARANCE = { current: 'success', 'out-of-date': 'warning', superseded: 'neutral' } as const;
const STATUS_LABEL = { current: 'Current', 'out-of-date': 'Out of date', superseded: 'Superseded' } as const;

/** The second signature: who gave it, or the way to give it for anyone but the person who saved the assessment. */
function SecondSignature({ record, updateId, canSign, onSigned }: { record: UpdateReview['records'][number]; updateId: string; canSign: boolean; onSigned: () => Promise<void> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { signature } = record;

  if (signature) {
    return (
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={signature.decision === 'objected' || !signature.fits ? 'removed' : 'success'}>
          {!signature.fits ? 'Signed for other content' : signature.decision === 'agreed' ? 'Signed by a second person' : 'Second person objected'}
        </Lozenge>
        <Person accountId={signature.by} />
        <Text>
          on {signature.at.slice(0, 10)}
          {signature.note && signature.decision === 'agreed' ? `: ${signature.note}` : ''}
        </Text>
      </Inline>
    );
  }
  if (record.status === 'superseded') return null;
  if (record.status === 'out-of-date' || !canSign || record.mine) {
    return (
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge>Not signed yet</Lozenge>
        <Text>
          {record.status === 'out-of-date'
            ? 'It is out of date, so there is nothing to sign.'
            : record.mine
              ? 'You saved it, so someone else has to sign it as the second person.'
              : 'Someone who can edit the work item has to sign it as the second person.'}
        </Text>
      </Inline>
    );
  }

  const sign = async (decision: 'agreed' | 'objected') => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.signAssessment(updateId, { recordId: record.id, digest: record.digest, decision, note });
      if (r.ok) await onSigned();
      else setError(r.error);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const field = `warrant-sign-${record.id}`;
  return (
    <Stack space="space.050">
      <Label labelFor={field}>Sign {record.id} as the second person</Label>
      <TextArea id={field} name={field} minimumRows={1} maxLength={1000} placeholder="Remark, or what is wrong with it" value={note} onChange={(e) => setNote(e.target.value)} />
      <Inline space="space.100">
        <Button onClick={() => void sign('agreed')} isDisabled={busy}>
          I agree with it
        </Button>
        <Button onClick={() => void sign('objected')} isDisabled={busy}>
          I object
        </Button>
      </Inline>
      <HelperMessage>A signature stays. It covers exactly this content, by its fingerprint.</HelperMessage>
      {error && <Text>{error}</Text>}
    </Stack>
  );
}

function RecordCard({
  record,
  updateId,
  canPost,
  onPosted,
}: {
  record: UpdateReview['records'][number];
  updateId: string;
  canPost: boolean;
  onPosted: () => Promise<void>;
}) {
  const [posted, setPosted] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const share = async (as: 'comment' | 'file' | 'dossier') => {
    setBusy(true);
    try {
      const send = { comment: api.postAssessment, file: api.attachAssessment, dossier: api.attachDossier }[as];
      const r = await send(updateId, record.id);
      setPosted(
        r.ok
          ? { ok: true, text: as === 'comment' ? `Posted as a comment on ${r.issueKey}.` : as === 'dossier' ? `${record.id}-dossier.pdf is attached to ${r.issueKey}. Open it there, print it or send it on.` : `${record.id}.json is attached to ${r.issueKey}, and its fingerprint is in a comment beside it. Anyone can compare the two without Warrant.` }
          : { ok: false, text: r.error },
      );
      if (r.ok) await onPosted();
    } catch (e) {
      setPosted({ ok: false, text: message(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Strong>{record.id}</Strong>
        <Lozenge appearance={STATUS_APPEARANCE[record.status]}>{STATUS_LABEL[record.status]}</Lozenge>
        <Text>{record.statusText}</Text>
      </Inline>
      <Text>
        Scope: {record.scope.approval}. {record.scope.changes.join('; ')}. RXSWIN {record.scope.rxswin} before,{' '}
        {record.scope.rxswinAfter} after{record.scope.integrityReference ? ` (integrity data: ${record.scope.integrityReference})` : ''}. Functions {record.scope.changesFunctions ? 'changed' : 'unchanged'}, approval
        parameter {record.scope.changesApprovalParameter ? 'changed' : 'unchanged'}, information package{' '}
        {record.scope.changesInformationPackage ? 'to be updated' : 'unchanged'}. Also considered: {record.scope.otherSystems}
      </Text>
      <Text>
        Evidence: {record.summary}, revision {record.revision}.
      </Text>
      {record.checks.length > 0 && (
        <Text>Outside the rules: {record.checks.map((c) => `${c.title}: ${c.label.toLowerCase()}${c.reference ? ` (${c.reference})` : ''}`).join('; ')}.</Text>
      )}
      <Text>
        Notification: {record.notification.affectsType ? 'affects the approved type' : 'no effect on the approved type'};
        approval {record.notification.approvalSought ? 'sought' : 'not sought'}. {record.notification.rationale}
      </Text>
      <Text>
        Authority: {record.authority.label}
        {record.authority.reference ? ` (${record.authority.reference})` : ''}
      </Text>
      {record.attention.length > 0 && (
        <SectionMessage appearance="warning" title={record.attention.length === 1 ? 'One open point' : `${record.attention.length} open points`}>
          {record.attention.map((a) => (
            <Text key={a}>{a}</Text>
          ))}
        </SectionMessage>
      )}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text>Saved {record.savedAt.slice(0, 16).replace('T', ' ')} UTC by</Text>
        <Person accountId={record.reviewer} />
      </Inline>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={record.digestVerified ? 'success' : 'danger'}>
          {record.digestVerified ? 'Unchanged since it was saved' : 'Changed after it was saved'}
        </Lozenge>
        <Text>SHA-256</Text>
        <Code>{record.digest.slice(0, 16)}</Code>
      </Inline>
      <SecondSignature record={record} updateId={updateId} canSign={canPost} onSigned={onPosted} />
      {record.resealed && (
        <Text>
          The digest was renewed on {record.resealed.on}, because the ID of a closed Atlassian account was erased. Before that:{' '}
          {record.resealed.from.slice(0, 16)}.
        </Text>
      )}
      {record.status !== 'superseded' && (
        <Inline space="space.100" shouldWrap>
          <SaveFile updateId={updateId} kind="dossier" recordId={record.id} name={`${record.id}-dossier.pdf`} type="application/pdf" />
          <SaveFile updateId={updateId} kind="record" recordId={record.id} name={`${record.id}.json`} type="application/json" />
        </Inline>
      )}
      {canPost && record.status !== 'superseded' && (
        <Inline space="space.100" shouldWrap>
          <Button appearance="primary" onClick={() => void share('dossier')} isDisabled={busy}>
            Attach the dossier as a PDF
          </Button>
          <Button onClick={() => void share('comment')} isDisabled={busy}>
            Post to the Jira work item
          </Button>
          <Button onClick={() => void share('file')} isDisabled={busy}>
            Attach as a file to verify
          </Button>
        </Inline>
      )}
      {posted && <Text>{posted.text}</Text>}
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
  const [again, setAgain] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const latest = review.records[0];
  // An empty form beside a valid assessment would look like open work.
  const answered = latest?.status === 'current' && !again;

  const save = async () => {
    if (review.revision === undefined || review.evidence === undefined || !review.assumptionsVersion) return;
    const { changesFunctions, changesApprovalParameter, changesInformationPackage, affectsType, approvalSought } = draft;
    if (!changesFunctions || !changesApprovalParameter || !changesInformationPackage || !affectsType || !approvalSought) {
      setError('Answer every yes-or-no question.');
      return;
    }
    setBusy(true);
    setError(null);
    setSavedId(null);
    try {
      const checks = review.notDecided.map(({ id, title }) => ({ id, title, status: 'open' as const, reference: '', ...draft.checks[id] }));
      const answers = { ...draft, checks, changesFunctions, changesApprovalParameter, changesInformationPackage, affectsType, approvalSought };
      const result = await api.saveAssessment(updateId, review.revision, review.evidence, review.assumptionsVersion, answers);
      if (result.ok) {
        setSavedId(result.id);
        setDraft(EMPTY);
        setAgain(false);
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
  const saved = (
    <Stack space="space.200">
      <Heading size="small">Saved assessments</Heading>
      {review.records.length === 0 ? (
        <Text>None yet.</Text>
      ) : (
        review.records.map((r) => <RecordCard key={r.id} record={r} updateId={updateId} canPost={review.canEdit} onPosted={onSaved} />)
      )}
    </Stack>
  );

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">Manufacturer's assessment for UN R156</Heading>
        <Text>
          For every software update, UN R156 asks whether test results no longer cover the vehicle (7.1.1.9 b, or 7.1.1.10 b
          in its 01 series). The reviewer answers; Warrant freezes the evidence behind the answer. A saved assessment never
          changes. A new one replaces it.
        </Text>
      </Stack>

      {savedId && (
        <SectionMessage appearance="success" title={`Saved as ${savedId}`}>
          <Text>It stands under Saved assessments.</Text>
        </SectionMessage>
      )}

      {answered && saved}
      {answered && review.canEdit && (
        <Inline>
          <Button onClick={() => setAgain(true)}>Write a new assessment</Button>
        </Inline>
      )}

      {!answered && (review.canEdit ? (
        <Stack space="space.200">
          {review.approval.sample && (
            <Inline>
              <Button onClick={() => setDraft(SAMPLE)}>Fill in sample answers</Button>
            </Inline>
          )}
          <Stack space="space.100">
            <Heading size="xsmall">1. Scope</Heading>
            <Text>
              {[...review.view.changes, ...review.view.componentChanges].map((c) => `${c.label}: ${c.from} to ${c.to}`).join('; ') ||
                'No change from the approved software'}
              . {review.view.noImpactIdentified ? 'No braking value changed.' : 'Braking values changed.'}
            </Text>
            <Question name="changesFunctions" value={draft.changesFunctions} onChange={(v) => set({ changesFunctions: v })}>
              Does the update add, alter or enable a function?
            </Question>
            <Question name="changesApprovalParameter" value={draft.changesApprovalParameter} onChange={(v) => set({ changesApprovalParameter: v })}>
              Does it change a parameter the regulation uses to define or test the type?
            </Question>
            <Question name="changesInformationPackage" value={draft.changesInformationPackage} onChange={(v) => set({ changesInformationPackage: v })}>
              Does the information package have to change?
            </Question>
            <Label labelFor="warrant-rxswin">RXSWIN after the update</Label>
            <Textfield
              id="warrant-rxswin"
              name="rxswinAfter"
              value={draft.rxswinAfter}
              onChange={(e) => set({ rxswinAfter: String(e.target.value ?? '') })}
            />
            <Label labelFor="warrant-integrity">Integrity data of the new software (optional)</Label>
            <Textfield
              id="warrant-integrity"
              name="integrityReference"
              placeholder="Checksum, or where it is kept"
              value={draft.integrityReference}
              onChange={(e) => set({ integrityReference: String(e.target.value ?? '') })}
            />
            <Label labelFor="warrant-scope">What else did you look at?</Label>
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
              From revision {review.revision}: {supported} of {review.view.rows.length} tests still count,{' '}
              {review.newRunsNeeded} new runs needed. The rules answer this one; you cannot edit it.
            </Text>
          </Stack>

          {review.notDecided.length > 0 && (
            <Stack space="space.150">
              <Heading size="xsmall">3. What the rules do not decide</Heading>
              {review.notDecided.map((q) => (
                <CheckField key={q.id} question={q} value={draft.checks[q.id]} onChange={(v) => setDraft((d) => ({ ...d, checks: { ...d.checks, [q.id]: v } }))} />
              ))}
            </Stack>
          )}

          <Stack space="space.050">
            <Heading size="xsmall">{review.notDecided.length > 0 ? 4 : 3}. Notification</Heading>
            <Question name="affectsType" value={draft.affectsType} onChange={(v) => set({ affectsType: v })}>
              Does the change affect the approved type's performance or documentation?
            </Question>
            <Question name="approvalSought" value={draft.approvalSought} onChange={(v) => set({ approvalSought: v })}>
              Was approval sought?
            </Question>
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
            <Heading size="xsmall">{review.notDecided.length > 0 ? 5 : 4}. Authority status</Heading>
            <Label labelFor="warrant-authority">What the approval authority answered</Label>
            <Select
              inputId="warrant-authority"
              options={AUTHORITY_OPTIONS}
              value={AUTHORITY_OPTIONS.find((o) => o.value === draft.authorityStatus)}
              onChange={(o: { value: AuthorityStatus } | null) => o && set({ authorityStatus: o.value })}
            />
            {draft.authorityStatus === 'extension-granted' && <HelperMessage>New updates of this approval will start from this software.</HelperMessage>}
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
              {busy ? 'Saving…' : latest ? `Save assessment, replacing ${latest.id}` : 'Save assessment'}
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
      ))}
      {!answered && saved}

      <Text>
        Kept in your software update management system, not here: target vehicles and their configuration,
        installation conditions, safe execution, and verification of the update (R156 7.1.2).
      </Text>
    </Stack>
  );
}
