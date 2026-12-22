import React, { useEffect, useState } from 'react';
import { Checkbox, HelperMessage, Inline, Label, List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Strong, Text, Textfield } from '@forge/react';
import type { ReadChange } from '../updates/read-change';
import type { TrialView } from '../updates/trial';
import type { ReleaseRisk } from '../updates/release';
import type { ApprovalView } from '../view/approval-view';
import { withUnit } from '../view/format';
import type { FleetRow } from '../updates/fleet';
import { api, message, type ChangeEdits } from './api';
import { STATE_APPEARANCE } from './appearance';
import { Fleet } from './Fleet';
import { ReleaseRisks } from './ReleaseRisks';

/** One field for every value and component of the approved software. */
export function ChangeFields({
  approval,
  change,
  onChange,
  prefix,
}: {
  approval: ApprovalView;
  change: ChangeEdits;
  onChange: (change: ChangeEdits) => void;
  /** Keeps the field ids of two forms apart. */
  prefix: string;
}) {
  return (
    <Stack space="space.150">
      {approval.values.map((v) => (
        <Stack key={v.key} space="space.050">
          <Label labelFor={`${prefix}-${v.key}`}>{v.unit ? `${v.label} (${v.unit})` : v.label}</Label>
          <Textfield
            id={`${prefix}-${v.key}`}
            name={v.key}
            type="number"
            width="small"
            value={change.edits[v.key] ?? String(v.approved)}
            onChange={(e) => onChange({ ...change, edits: { ...change.edits, [v.key]: String(e.target.value ?? '') } })}
          />
          <HelperMessage>{`The ${v.meaning}. Approved: ${v.approved} ${v.unit}. Affects ${v.affects}.`}</HelperMessage>
        </Stack>
      ))}
      {approval.components.map((c) => (
        <Stack key={c.key} space="space.050">
          <Label labelFor={`${prefix}-${c.key}`}>{`${c.label} version`}</Label>
          <Textfield
            id={`${prefix}-${c.key}`}
            name={c.key}
            width="small"
            value={change.components[c.key] ?? c.approved}
            onChange={(e) => onChange({ ...change, components: { ...change.components, [c.key]: String(e.target.value ?? '') } })}
          />
          <HelperMessage>{`Approved: ${c.approved}. Affects ${c.affects}.${c.affects.startsWith('no ') ? '' : ' A new version costs those tests until an engineer states that nothing else changed.'}`}</HelperMessage>
        </Stack>
      ))}
    </Stack>
  );
}

export interface TrialState {
  trial: TrialView | null;
  /** The same change on the other vehicles. */
  fleet: FleetRow[];
  /** Updates it does not fit into one release with. */
  risks: ReleaseRisk[];
  problem: string | null;
  busy: boolean;
}

/** The answer for a change while it is being typed. Nothing is saved. */
export function useTrial(change: ChangeEdits | null): TrialState {
  const [state, setState] = useState<TrialState>({ trial: null, fleet: [], risks: [], problem: null, busy: false });
  const asked = change && JSON.stringify(change);

  useEffect(() => {
    if (!asked) return undefined;
    let current = true;
    setState((s) => ({ ...s, busy: true }));
    // Wait for a pause in typing.
    const timer = setTimeout(() => {
      api
        .tryChange(JSON.parse(asked) as ChangeEdits)
        .then((r) => current && setState(r.ok ? { trial: r.trial, fleet: r.fleet, risks: r.risks, problem: null, busy: false } : { trial: null, fleet: [], risks: [], problem: r.error, busy: false }))
        .catch((e: unknown) => current && setState({ trial: null, fleet: [], risks: [], problem: message(e), busy: false }));
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [asked]);

  return state;
}

/** The answer in one message, with the open cases below it. */
export function TrialAnswer({ trial, fleet, risks, busy }: Pick<TrialState, 'trial' | 'fleet' | 'risks' | 'busy'>) {
  // The answer for the values before is not shown while the new one is worked out.
  if (!trial || busy) {
    return busy ? (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Deciding the tests" />
        <Text>Deciding the tests…</Text>
      </Inline>
    ) : null;
  }
  return (
    <Stack space="space.100">
      <SectionMessage appearance={trial.open.length > 0 ? 'warning' : 'success'} title={trial.headline}>
        <Text>
          {trial.changes.join('; ')}. {trial.assumed > 0 ? `${trial.assumed === trial.kept ? 'All' : `${trial.assumed} of them`} count because an engineer accepted an assumption. ` : ''}
          Nothing is saved yet.
        </Text>
      </SectionMessage>
      <ReleaseRisks risks={risks} name="This change" />
      {trial.declarations.map((d) => (
        <Text key={d.item}>
          <Strong>{d.item}</Strong> is {d.says}, {d.byAccount ? 'by a reviewer named under Assumptions,' : `by ${d.by}`} on {d.date}. {d.basis}
        </Text>
      ))}
      {trial.activationRangeChanged && <Text>The speed range of emergency braking changes. Warrant does not judge this; a reviewer has to look at it.</Text>}
      {trial.open.length > 0 && (
        <List type="unordered">
          {trial.open.map((c) => (
            <ListItem key={c.caseId}>
              {c.caseLabel} <Lozenge appearance={STATE_APPEARANCE[c.state]}>{c.stateLabel}</Lozenge> {c.why}
            </ListItem>
          ))}
        </List>
      )}
      <Fleet rows={fleet.filter((r) => r.found === 'changes')} />
    </Stack>
  );
}

/** What was read out of a work item, with the sentence behind each value. */
export function ReadFrom({ read, issueKey }: { read: ReadChange; issueKey: string }) {
  return (
    <Stack space="space.100">
      {read.changes.length > 0 && (
        <Stack space="space.050">
          <Text>
            <Strong>Read from {issueKey}</Strong>
          </Text>
          <List type="unordered">
            {read.changes.map((c) => (
              <ListItem key={c.key}>
                {c.label}: {withUnit(c.approved ?? 'new', c.unit)} to {withUnit(c.to, c.unit)}, from {c.inComment ? 'a comment: ' : ''}“{c.quote}”
              </ListItem>
            ))}
          </List>
        </Stack>
      )}
      {read.warnings.map((w) => (
        <SectionMessage key={w} appearance="warning" title="The text and the answer differ here">
          <Text>{w}</Text>
        </SectionMessage>
      ))}
      {read.unclear.length > 0 && (
        <SectionMessage appearance="warning" title="Warrant did not guess these values">
          <Text>Enter them below.</Text>
          <List type="unordered">
            {read.unclear.map((u) => (
              <ListItem key={`${u.label}-${u.quote}`}>
                {u.label}: {u.why} “{u.quote}”
              </ListItem>
            ))}
          </List>
        </SectionMessage>
      )}
      {read.changes.length === 0 && read.unclear.length === 0 && (
        <Text>
          {read.already ? `${read.already.join(' ')} So ${issueKey} changes nothing in this approval.` : `${issueKey} names no value or component of this approval.`} Enter the change below.
        </Text>
      )}
    </Stack>
  );
}

/** Part of the text could not be read, so a person says that the values below are complete. */
export function UnclearChecked({ read, checked, onChange }: { read: ReadChange; checked: boolean; onChange: (checked: boolean) => void }) {
  if (read.unclear.length === 0) return null;
  const names = [...new Set(read.unclear.map((u) => u.label))].join(', ');
  return <Checkbox name="unclear-checked" label={`The values below are complete. I checked: ${names}`} isChecked={checked} onChange={(e) => onChange(e.target.checked === true)} />;
}

/** The values of a reading as a form holds them. */
export function editsOf(approvalId: string, read: ReadChange): ChangeEdits {
  const of = (kind: 'parameter' | 'component') => Object.fromEntries(read.changes.filter((c) => c.kind === kind).map((c) => [c.key, String(c.to)]));
  return { approvalId, edits: of('parameter'), components: of('component') };
}
