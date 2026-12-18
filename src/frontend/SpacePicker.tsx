import React, { useEffect, useState } from 'react';
import { Label, Select, Stack, Text } from '@forge/react';
import type { ProjectInfo } from '../jira/port';
import { api, failed, message } from './api';

/** On the page in the Apps menu there is no current space, so the user picks where work items go. */
export function SpacePicker({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const [spaces, setSpaces] = useState<ProjectInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listSpaces()
      .then((r) => (failed(r) ? setError(r.error) : setSpaces(r.spaces)))
      .catch((e: unknown) => setError(message(e)));
  }, []);

  if (error) return <Text>{error}</Text>;
  if (spaces?.length === 0) return <Text>Create a Jira space first. Warrant puts its work items there.</Text>;
  const options = (spaces ?? []).map((s) => ({ label: `${s.name} (${s.key})`, value: s.id }));
  return (
    <Stack space="space.050">
      <Label labelFor="warrant-space">Jira space for new work items</Label>
      <Select
        inputId="warrant-space"
        options={options}
        isLoading={spaces === null}
        placeholder="Choose a space"
        value={options.find((o) => o.value === value)}
        onChange={(o: { value: string } | null) => o && onChange(o.value)}
      />
    </Stack>
  );
}
