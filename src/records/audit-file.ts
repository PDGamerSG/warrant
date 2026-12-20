// A saved assessment as a file that can be checked without Warrant: the record, its
// digest, and how the digest is made. scripts/verify-assessment.mjs does the check.

import { sealed } from './assessment';
import { canonicalJson, digestOf } from './digest';
import type { AssessmentRecord } from './types';

export const AUDIT_FORMAT = 'warrant-assessment-1';

export function auditFile(record: AssessmentRecord): { name: string; text: string } {
  return {
    name: `${record.id}.json`,
    text: `${JSON.stringify(
      {
        format: AUDIT_FORMAT,
        howToVerify: 'SHA-256 of "record" as JSON with sorted keys and no spaces, in UTF-8, equals the SHA-256 in the Jira comment beside this file. "digest" repeats it.',
        digest: record.digest,
        ...(record.resealed && { renewedDigest: { ...record.resealed, why: 'The id of a closed Atlassian account was erased.' } }),
        // Sorted, so that two exports of the same record are the same file.
        record: JSON.parse(canonicalJson(sealed(record))) as unknown,
      },
      null,
      2,
    )}\n`,
  };
}

/** True when the record in the file is the one its digest was made from. */
export function verifyAuditFile(text: string): boolean {
  const file = JSON.parse(text) as { format?: unknown; digest?: unknown; record?: unknown };
  return file.format === AUDIT_FORMAT && typeof file.digest === 'string' && digestOf(file.record) === file.digest;
}
