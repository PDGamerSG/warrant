import React, { useEffect, useState } from 'react';
import {
  Button,
  CheckboxGroup,
  DatePicker,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Strong,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import type { AssumptionImpact } from '../updates/assumption-impact';
import type { AssumptionRow } from '../view/assumption-view';
import { api, message, type UpdateReview } from './api';
import { Person } from './Person';

/** Updates named before an assumption is withdrawn. */
const SHOWN = 8;

const APPEARANCE = { active: 'success', expired: 'neutral', withdrawn: 'removed', 'not-yet': 'neutral' } as const;

function Reviewer({ row }: { row: AssumptionRow }) {
  return row.byAccount ? <Person accountId={row.reviewer} /> : <Text>{row.reviewer}</Text>;
}

/** What withdrawing would cost, read when someone thinks about it. */
function Impact({ approvalId, assumptionId }: { approvalId: string; assumptionId: string }) {
  const [impact, setImpact] = useState<AssumptionImpact | null>(null);
  useEffect(() => {
    let current = true;
    api
      .getAssumptionImpact(approvalId, assumptionId)
      .then((r) => current && setImpact(r))
      .catch((e: unknown) => current && setImpact({ ok: false, error: message(e) }));
    return () => {
      current = false;
    };
  }, [approvalId, assumptionId]);

  if (!impact) return <Text>Working out which updates rest on it…</Text>;
  if (!impact.ok) return <Text>Which updates rest on it could not be worked out: {impact.error}</Text>;
  const { updates, notRead } = impact;
  return (
    <SectionMessage
      appearance={updates.length > 0 ? 'warning' : 'information'}
      title={updates.length > 0 ? `${updates.length === 1 ? 'One update rests' : `${updates.length} updates rest`} on ${assumptionId}` : `No update rests on ${assumptionId}`}
    >
      {updates.slice(0, SHOWN).map((u) => (
        <Text key={u.updateId}>
          {u.updateId} ({u.summary}): {u.testsLost} {u.testsLost === 1 ? 'test' : 'tests'} would stop counting, {u.runsWithout} new runs instead of {u.runsNow}.
        </Text>
      ))}
      {updates.length > SHOWN && <Text>And {updates.length - SHOWN} more.</Text>}
      {updates.length === 0 && <Text>Withdrawing it would change no answer today.</Text>}
      {notRead > 0 && <Text>{notRead} older updates were not looked at.</Text>}
    </SectionMessage>
  );
}

function Withdraw({ row, approvalId, onDone }: { row: { id: string }; approvalId: string; onDone: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.withdrawAssumption(approvalId, row.id, reason);
      if (r.ok) await onDone();
      else setError(r.error);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  if (!asking) {
    return (
      <Inline>
        <Button appearance="subtle" onClick={() => setAsking(true)}>
          Withdraw {row.id}
        </Button>
      </Inline>
    );
  }
  return (
    <Stack space="space.100">
      <Impact approvalId={approvalId} assumptionId={row.id} />
      <Label labelFor={`withdraw-${row.id}`}>Why does {row.id} no longer hold?</Label>
      <TextArea id={`withdraw-${row.id}`} name="reason" minimumRows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Text>
        Its tests lose it at once, in every update of this approval. It stays on record, and it cannot be switched on again.
      </Text>
      <Inline space="space.100">
        <Button appearance="warning" onClick={() => void withdraw()} isDisabled={busy}>
          {busy ? 'Withdrawing…' : `Withdraw ${row.id}`}
        </Button>
        <Button appearance="subtle" onClick={() => setAsking(false)} isDisabled={busy}>
          Keep it
        </Button>
      </Inline>
      {error && (
        <SectionMessage appearance="error" title="Not withdrawn">
          <Text>{error}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}

function Add({ review, onDone }: { review: UpdateReview; onDone: (id: string) => Promise<void> }) {
  const values = review.maps;
  const [parameter, setParameter] = useState(values[0]?.parameter ?? '');
  const [lo, setLo] = useState('');
  const [hi, setHi] = useState('');
  const [caseIds, setCaseIds] = useState<string[]>([]);
  const [basis, setBasis] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = values.find((v) => v.parameter === parameter);
  const options = values.map((v) => ({ label: `${v.label} (${v.unit})`, value: v.parameter }));

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.addAssumption({ approvalId: review.approval.id, parameter, lo, hi, caseIds, basis, expiresAt });
      if (r.ok) await onDone(r.id);
      else setError(r.error);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Label labelFor="assumption-value">Braking value</Label>
        <Select
          inputId="assumption-value"
          options={options}
          value={options.find((o) => o.value === parameter)}
          onChange={(o: { value: string } | null) => o && setParameter(o.value)}
        />
      </Stack>
      <Inline space="space.150" shouldWrap rowSpace="space.100">
        <Stack space="space.050">
          <Label labelFor="assumption-lo">From</Label>
          <Textfield id="assumption-lo" name="lo" type="number" width="small" value={lo} onChange={(e) => setLo(String(e.target.value ?? ''))} />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="assumption-hi">To</Label>
          <Textfield id="assumption-hi" name="hi" type="number" width="small" value={hi} onChange={(e) => setHi(String(e.target.value ?? ''))} />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="assumption-until">Last valid day (optional)</Label>
          <DatePicker id="assumption-until" name="expiresAt" value={expiresAt} onChange={(v: string) => setExpiresAt(v)} />
        </Stack>
      </Inline>
      {chosen && (
        <Text>
          Approved: {chosen.current} {chosen.unit}. The runs were driven there, so a useful range includes it.
        </Text>
      )}
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Strong>Tests it covers</Strong>
          <Button appearance="subtle" onClick={() => setCaseIds(review.view.rows.map((r) => r.caseId))}>
            All
          </Button>
          <Button appearance="subtle" onClick={() => setCaseIds([])}>
            None
          </Button>
        </Inline>
        <CheckboxGroup
          name="assumption-cases"
          options={review.view.rows.map((r) => ({ label: r.caseLabel, value: r.caseId }))}
          value={caseIds}
          onChange={(v: string[]) => setCaseIds(v)}
        />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="assumption-basis">What it rests on</Label>
        <TextArea
          id="assumption-basis"
          name="basis"
          minimumRows={2}
          maxLength={1000}
          placeholder="Sensitivity study, its number and its result"
          value={basis}
          onChange={(e) => setBasis(e.target.value)}
        />
      </Stack>
      <Inline>
        <Button appearance="primary" onClick={() => void add()} isDisabled={busy}>
          {busy ? 'Adding…' : 'Add assumption in my name'}
        </Button>
      </Inline>
      {error && (
        <SectionMessage appearance="error" title="Not added">
          <Text>{error}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}

export function Assumptions({ review, onChanged }: { review: UpdateReview; onChanged: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">Assumptions of this approval</Heading>
        <Text>
          An assumption says that for named tests, results do not change while one braking value stays in a range and every
          other braking value stays as approved. It has an author and a basis. Assumptions never combine, and they apply to
          every update of the approval.
        </Text>
      </Stack>
      {added && (
        <SectionMessage appearance="success" title={`${added} added`}>
          <Text>Every test above was decided again with it.</Text>
        </SectionMessage>
      )}
      {review.assumptions.length === 0 && <Text>None yet.</Text>}
      {review.assumptions.map((a) => (
        <Stack key={a.id} space="space.050">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Strong>
              {a.id}: {a.parameter} {a.range}
            </Strong>
            <Lozenge appearance={APPEARANCE[a.status]} maxWidth={300}>
              {a.statusText}
            </Lozenge>
            {a.carries > 0 && (
              <Text>
                carries {a.carries} {a.carries === 1 ? 'case' : 'cases'} of this update
              </Text>
            )}
          </Inline>
          <Text>{a.basis}</Text>
          <Text>
            Covers {a.cases.length === review.view.rows.length ? 'every test' : a.cases.join('; ')}.
          </Text>
          <Inline space="space.050" alignBlock="center" shouldWrap>
            <Text>Approved {a.approvedAt} by</Text>
            <Reviewer row={a} />
          </Inline>
          {a.withdrawal && (
            <Inline space="space.050" alignBlock="center" shouldWrap>
              <Text>Withdrawn {a.withdrawal.date}: {a.withdrawal.reason}</Text>
              <Person accountId={a.withdrawal.reviewer} />
            </Inline>
          )}
          {review.stored && review.canEdit && a.status === 'active' && (
            <Withdraw row={a} approvalId={review.approval.id} onDone={onChanged} />
          )}
        </Stack>
      ))}
      {review.statements.length > 0 && (
        <Stack space="space.100">
          <Heading size="small">Statements about new versions</Heading>
          <Text>Each says that a new version of a component changes nothing in braking, except the values listed in an update.</Text>
          {review.statements.map((s) => (
            <Stack key={s.id} space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Strong>
                  {s.id}: {s.what}
                </Strong>
                <Lozenge appearance={s.active ? 'success' : 'removed'}>{s.withdrawal ? `Withdrawn ${s.withdrawal.date}` : 'Active'}</Lozenge>
              </Inline>
              <Text>{s.basis}</Text>
              <Inline space="space.050" alignBlock="center" shouldWrap>
                <Text>Stated {s.approvedAt} by</Text>
                {s.byAccount ? <Person accountId={s.reviewer} /> : <Text>{s.reviewer}</Text>}
              </Inline>
              {s.withdrawal && <Text>Withdrawn: {s.withdrawal.reason}</Text>}
              {review.canEdit && s.active && <Withdraw row={s} approvalId={review.approval.id} onDone={onChanged} />}
            </Stack>
          ))}
        </Stack>
      )}
      {review.stored && review.canEdit ? (
        adding ? (
          <Add
            review={review}
            onDone={async (id) => {
              await onChanged();
              setAdding(false);
              setAdded(id);
            }}
          />
        ) : (
          <Inline>
            <Button onClick={() => setAdding(true)}>Add an assumption</Button>
          </Inline>
        )
      ) : (
        <Text>{review.stored ? 'You can read these but not change them.' : 'Load the sample to add or withdraw one.'}</Text>
      )}
    </Stack>
  );
}
