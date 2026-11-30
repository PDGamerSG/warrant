import type { CaseState } from '../engine/types';

export const STATE_APPEARANCE: Record<CaseState, 'success' | 'information' | 'warning' | 'danger' | 'neutral'> = {
  'carried-forward': 'success',
  'carried-forward-under-assumption': 'information',
  'needs-evidence': 'warning',
  'on-hold': 'danger',
  'evidence-restricted': 'neutral',
  'unable-to-verify': 'neutral',
};
