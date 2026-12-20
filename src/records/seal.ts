// What the digest of a saved assessment covers, and whether a record still fits its own.

import { digestOf } from './digest';
import type { AssessmentRecord } from './types';

export type Sealed = Omit<AssessmentRecord, 'digest' | 'resealed'>;

/** The part of a record its digest covers: all of it but the digest and the note about a renewed one. */
export const sealed = ({ digest: _digest, resealed: _resealed, ...rest }: AssessmentRecord): Sealed => rest;

export const isIntact = (record: AssessmentRecord): boolean => digestOf(sealed(record)) === record.digest;
