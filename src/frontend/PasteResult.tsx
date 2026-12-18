import React, { useState } from 'react';
import { Button, Heading, Inline, Label, SectionMessage, Stack, Text, TextArea } from '@forge/react';
import { api } from './api';
import type { ImportOutcome } from '../evidence/import';
import { RUN_COLUMNS } from '../evidence/run-row';

const CHECK_TEXT: Record<string, string> = {
  'impact-speed': 'impact speed',
  'warning-timing': 'warning timing',
  'warning-modes': 'warning modes',
  'braking-demand': 'braking demand',
  activation: 'activation',
};

export function PasteResult({
  updateId,
  example,
  caseLabel,
  onImported,
}: {
  updateId: string;
  example: string | undefined;
  caseLabel: (caseId: string) => string;
  onImported: () => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  const submit = async () => {
    setBusy(true);
    setOutcome(null);
    try {
      const result = await api.importRun(updateId, text);
      setOutcome(result);
      if (result.ok) {
        setText('');
        await onImported();
      }
    } catch (e) {
      setOutcome({ ok: false, errors: [e instanceof Error ? e.message : 'The result was not imported.'] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading size="small">Add a test result</Heading>
      <Text>
        Paste one run with its header row, copied from a spreadsheet or a CSV file. Warrant checks it, and the rules decide
        what it means for its case. To see what a failed run does, use the sample.
      </Text>
      {example && (
        <Inline>
          <Button onClick={() => setText(example)} isDisabled={busy}>
            Fill in a sample failed run
          </Button>
        </Inline>
      )}
      <Label labelFor="warrant-paste">Result row</Label>
      <TextArea
        id="warrant-paste"
        name="result"
        isMonospaced
        minimumRows={4}
        maxLength={4000}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Inline space="space.100" shouldWrap>
        <Button appearance="primary" onClick={() => void submit()} isDisabled={busy || text.trim() === ''}>
          {busy ? 'Importing…' : 'Import result'}
        </Button>
      </Inline>
      <Text>Columns: {RUN_COLUMNS.join(', ')}</Text>
      {outcome?.ok && (
        <SectionMessage appearance={outcome.failedChecks.length > 0 ? 'warning' : 'success'} title={`Imported ${outcome.run.ref}`}>
          <Text>
            {caseLabel(outcome.run.caseId)} on build {outcome.run.buildId}.{' '}
            {outcome.failedChecks.length > 0
              ? `Failed: ${outcome.failedChecks.map((c) => CHECK_TEXT[c] ?? c).join(', ')}.`
              : 'Every check passed.'}{' '}
            The case table shows the result.
          </Text>
        </SectionMessage>
      )}
      {outcome && !outcome.ok && (
        <SectionMessage
          appearance={outcome.duplicate ? 'information' : 'error'}
          title={outcome.duplicate ? 'Already imported' : 'Not imported'}
        >
          {outcome.errors.map((e) => (
            <Text key={e}>{e}</Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
}
