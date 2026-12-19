import React, { useCallback, useEffect, useState } from 'react';
import { Button, DynamicTable, Heading, Inline, Label, Link, ModalTransition, SectionMessage, Select, Spinner, Stack, Strong, Text } from '@forge/react';
import type { ApprovalView } from '../view/approval-view';
import { api, failed, message, type ApprovalSummary } from './api';
import { NewUpdate } from './NewUpdate';
import { Register } from './Register';
import { SetUpApproval } from './SetUpApproval';

const VEHICLE = { M1: 'Passenger car (M1)', N1: 'Van (N1)' } as const;

function Details({ a }: { a: ApprovalView }) {
  const rows = [
    ...a.values.map((v) => ({ key: v.key, name: v.label, approved: `${v.approved} ${v.unit}`.trim(), affects: v.affects, range: `${v.lo} to ${v.hi} ${v.unit}`.trim() })),
    ...a.components.map((c) => ({ key: c.key, name: c.label, approved: c.approved, affects: c.affects, range: '—' })),
    ...a.others.map((o) => ({ key: o.label, name: o.label, approved: o.approved, affects: o.affects, range: '—' })),
  ];
  return (
    <Stack space="space.150">
      <Text>
        {VEHICLE[a.category]}: {a.vehicleVariant}. {a.cases} cases ({a.groups.join(', ')}) and {a.runs} runs. Test plan{' '}
        {a.testPlanRevision}. RXSWIN {a.rxswin}. Approved software {a.build}.
      </Text>
      <DynamicTable
        label="Values and components of the approved software"
        head={{
          cells: [
            { key: 'name', content: 'Value or component' },
            { key: 'approved', content: 'Approved' },
            { key: 'affects', content: 'Affects' },
            { key: 'range', content: 'Can be tried from' },
          ],
        }}
        rows={rows.map((r) => ({
          key: r.key,
          cells: [
            { key: 'name', content: r.name },
            { key: 'approved', content: r.approved },
            { key: 'affects', content: r.affects },
            { key: 'range', content: r.range },
          ],
        }))}
      />
    </Stack>
  );
}

/** The approvals updates are assessed against: the sample, and the ones set up here. */
export function Approvals({
  spaceId,
  ready,
  onUpdate,
}: {
  spaceId: string | null;
  ready: boolean;
  /** Called with the id of an update created here. */
  onUpdate: (updateId: string) => void;
}) {
  const [approvals, setApprovals] = useState<ApprovalSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState<ApprovalView | null>(null);
  const [adding, setAdding] = useState(false);
  const [assessing, setAssessing] = useState(false);
  const [created, setCreated] = useState<{ id: string; issueKey: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (show?: string) => {
    setError(null);
    try {
      const r = await api.listApprovals();
      if (failed(r)) return setError(r.error);
      setApprovals(r.approvals);
      setSelected((s) => show ?? s ?? r.approvals.at(-1)?.id ?? null);
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selected) return undefined;
    let current = true;
    setDetails(null);
    api
      .getApproval(selected)
      .then((r) => {
        if (!current) return;
        if (failed(r)) setError(r.error);
        else setDetails(r.approval);
      })
      .catch((e: unknown) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [selected]);

  if (adding) {
    return (
      <SetUpApproval
        spaceId={spaceId}
        onCancel={() => setAdding(false)}
        onCreated={(id, issueKey) => {
          setAdding(false);
          setCreated({ id, issueKey });
          setDetails(null);
          setSelected(null);
          void load(id);
        }}
      />
    );
  }

  const options = (approvals ?? []).map((a) => ({ label: a.issueKey ? `${a.id} · ${a.name}` : a.name, value: a.id }));
  const summary = approvals?.find((a) => a.id === selected);
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="medium">Approvals</Heading>
        <Text>
          Every update is assessed against one approval: its test cases, the software it was granted for, and the runs driven
          with it.
        </Text>
      </Stack>
      {created && (
        <SectionMessage appearance="success" title={`Approval ${created.id} is set up`}>
          <Text>
            Its work item is <Link href={`/browse/${created.issueKey}`}>{created.issueKey}</Link>. Whoever can open that can see
            the approval. Now press Assess a change.
          </Text>
        </SectionMessage>
      )}
      {error && (
        <SectionMessage appearance="error" title="The approval could not be read">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {approvals && (
        <Stack space="space.050">
          <Label labelFor="warrant-approval">Approval</Label>
          <Select
            inputId="warrant-approval"
            options={options}
            value={options.find((o) => o.value === selected)}
            onChange={(o: { value: string } | null) => o && setSelected(o.value)}
          />
        </Stack>
      )}
      {summary?.issueKey && (
        <Text>
          <Strong>{summary.id}</Strong> · <Link href={`/browse/${summary.issueKey}`}>{summary.issueKey}</Link>
        </Text>
      )}
      {!details && !error && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Reading the approval" />
          <Text>Reading the approval…</Text>
        </Inline>
      )}
      {details && <Details a={details} />}
      {details && ready && <Register approvalId={details.id} />}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Button appearance={created ? 'primary' : 'default'} onClick={() => setAssessing(true)} isDisabled={!ready || !details}>
          Assess a change
        </Button>
        <Button appearance={created ? 'default' : 'primary'} onClick={() => setAdding(true)} isDisabled={!ready}>
          Set up your own approval
        </Button>
        {!ready && <Text>Available once Warrant is ready.</Text>}
      </Inline>
      <ModalTransition>
        {assessing && selected && (
          <NewUpdate
            approvalId={selected}
            spaceId={spaceId}
            onClose={() => setAssessing(false)}
            onCreated={(id) => {
              setAssessing(false);
              onUpdate(id);
            }}
          />
        )}
      </ModalTransition>
    </Stack>
  );
}
