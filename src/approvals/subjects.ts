// Names for the exactly-once records behind the Jira issues Warrant creates. Each name
// carries its approval, so clearing one approval never touches another's records.

/** The bundled sample's id. Its records keep the short names they always had. */
export const SAMPLE_APPROVAL_ID = 'sample-approval';

export function operationSubject(kind: 'update' | 'task' | 'request', approvalId: string, rest: string): string {
  return approvalId === SAMPLE_APPROVAL_ID ? `${kind}:${rest}` : `${kind}@${approvalId}:${rest}`;
}

/** SQL LIKE patterns that match every record of one approval. */
export function operationPatterns(approvalId: string): string[] {
  return [
    operationSubject('update', approvalId, '%'),
    operationSubject('task', approvalId, '%'),
    ...(approvalId === SAMPLE_APPROVAL_ID ? [operationSubject('request', approvalId, '%')] : [`approval:${approvalId}`]),
  ];
}
