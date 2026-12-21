import React, { useState } from 'react';
import { FileCard, Stack, Text } from '@forge/react';
import type { FileKind } from '../records/download';
import { api, message } from './api';

/** A file to save on the own computer. It is made when the download is pressed. */
export function SaveFile({ updateId, kind, recordId, name, type }: { updateId: string; kind: FileKind; recordId?: string; name: string; type: string }) {
  const [error, setError] = useState<string | null>(null);
  const download = async (): Promise<Blob | void> => {
    setError(null);
    try {
      const file = await api.getFile(updateId, kind, recordId);
      if (file.ok) return new Blob([Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0))], { type: file.type });
      setError(file.error);
    } catch (e) {
      setError(message(e));
    }
    return undefined;
  };
  return (
    <Stack space="space.050">
      <FileCard fileName={name} fileType={type} onDownload={download} />
      {error && <Text>{error}</Text>}
    </Stack>
  );
}
