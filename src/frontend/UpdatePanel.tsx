import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
} from '@forge/react';
import { api, type SampleUpdateSummary } from './api';
import type { CaseState } from '../engine/types';
import type { UpdateView, UpdateViewRow } from '../view/update-view';

const APPEARANCE: Record<CaseState, 'success' | 'information' | 'warning' | 'danger' | 'neutral'> = {
  'carried-forward': 'success',
  'carried-forward-under-assumption': 'information',
  'needs-evidence': 'warning',
  'on-hold': 'danger',
  'evidence-restricted': 'neutral',
  'unable-to-verify': 'neutral',
};

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

function evidenceText(row: UpdateViewRow): string {
  const refs = row.cited.map((c) => c.ref).join(', ');
  if (row.assumption) return `${refs} · ${row.assumption.id} (${row.assumption.parameter} ${row.assumption.range})`;
  return refs || '—';
}

function CaseTable({ view }: { view: UpdateView }) {
  const head = {
    cells: [
      { key: 'case', content: 'Case' },
      { key: 'state', content: 'State' },
      { key: 'why', content: 'Why' },
      { key: 'next', content: 'Next' },
      { key: 'evidence', content: 'Evidence' },
    ],
  };
  const rows = view.rows.map((row) => ({
    key: row.caseId,
    cells: [
      { key: 'case', content: row.caseLabel },
      { key: 'state', content: <Lozenge appearance={APPEARANCE[row.state]} maxWidth={300}>{row.stateLabel}</Lozenge> },
      { key: 'why', content: row.why },
      { key: 'next', content: row.nextAction ?? '—' },
      { key: 'evidence', content: evidenceText(row) },
    ],
  }));
  return <DynamicTable head={head} rows={rows} />;
}

export function UpdatePanel() {
  const [updates, setUpdates] = useState<SampleUpdateSummary[]>([]);
  const [selected, setSelected] = useState('U-102');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [view, setView] = useState<UpdateView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .listSampleUpdates()
      .then((r) => setUpdates(r.updates))
      .catch((e: unknown) => setError(message(e)));
  }, []);

  const preview = useCallback(async (updateId: string, edits: Record<string, string>) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.previewSampleUpdate(updateId, edits);
      if (result.error) setError(result.error);
      else if (result.view) setView(result.view);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setDrafts({});
    void preview(selected, {});
  }, [selected, preview]);

  const current = updates.find((u) => u.id === selected);
  const options = updates.map((u) => ({ label: `${u.id} · ${u.summary}`, value: u.id }));
  const isDraft = Object.keys(drafts).length > 0;

  return (
    <Stack space="space.200">
      <Heading size="medium">Software update review</Heading>
      <SectionMessage appearance="discovery" title="Sample approval">
        <Text>
          A fictional M1 AEBS approval with invented lab results, all labelled SAMPLE. Only the case matrix comes from
          UN R152.
        </Text>
      </SectionMessage>

      <Stack space="space.050">
        <Label labelFor="warrant-update">Update</Label>
        <Select
          inputId="warrant-update"
          options={options}
          value={options.find((o) => o.value === selected)}
          onChange={(option: { value: string } | null) => option && setSelected(option.value)}
        />
      </Stack>

      {current && current.editable.length > 0 && (
        <Stack space="space.100">
          {current.editable.map((p) => (
            <Stack key={p.key} space="space.050">
              <Label labelFor={`edit-${p.key}`}>
                Proposed {p.key} ({p.unit}, {p.lo}–{p.hi})
              </Label>
              <Textfield
                id={`edit-${p.key}`}
                name={p.key}
                type="number"
                width="small"
                value={drafts[p.key] ?? String(p.proposed)}
                onChange={(e) => setDrafts({ ...drafts, [p.key]: String(e.target.value ?? '') })}
              />
            </Stack>
          ))}
          <Inline space="space.100" alignBlock="center">
            <Button appearance="primary" onClick={() => void preview(selected, drafts)} isDisabled={loading}>
              Preview
            </Button>
            <Button
              onClick={() => {
                setDrafts({});
                void preview(selected, {});
              }}
              isDisabled={loading || !isDraft}
            >
              Reset
            </Button>
            <Text>Preview only. Nothing is saved.</Text>
          </Inline>
        </Stack>
      )}

      {error && (
        <SectionMessage appearance="error" title="Preview failed">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {loading && !view && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Evaluating" />
          <Text>Evaluating…</Text>
        </Inline>
      )}

      {view && (
        <Stack space="space.150">
          <Stack space="space.050">
            <Heading size="small">{view.headline}</Heading>
            <Text>
              <Strong>{view.summary}</Strong>
            </Text>
            {view.changes.map((c) => (
              <Text key={c.key}>
                {c.key}: {c.from} → {c.to}
              </Text>
            ))}
            {view.componentChanges.map((c) => (
              <Text key={c.key}>
                {c.key}: {c.from} → {c.to}
              </Text>
            ))}
          </Stack>
          {view.activationRangeChanged && (
            <SectionMessage appearance="warning" title="Changed activation range requires review">
              <Text>A parameter that bounds where AEB activates changed. Warrant does not judge this; a reviewer must.</Text>
            </SectionMessage>
          )}
          <CaseTable view={view} />
        </Stack>
      )}
    </Stack>
  );
}
