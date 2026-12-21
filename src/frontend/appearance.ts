import type { CaseState } from '../engine/types';

export const STATE_APPEARANCE: Record<CaseState, 'success' | 'information' | 'warning' | 'danger' | 'neutral'> = {
  'carried-forward': 'success',
  'carried-forward-under-assumption': 'information',
  'needs-evidence': 'warning',
  'on-hold': 'danger',
  'evidence-restricted': 'neutral',
  'unable-to-verify': 'neutral',
};

/** The same colours for cells and tiles. Blue for "by assumption", so that it never looks like a driven test. */
export const STATE_BACKGROUND = {
  'carried-forward': 'color.background.success',
  'carried-forward-under-assumption': 'color.background.information',
  'needs-evidence': 'color.background.warning',
  'on-hold': 'color.background.danger',
  'evidence-restricted': 'color.background.neutral',
  'unable-to-verify': 'color.background.neutral',
} as const satisfies Record<CaseState, string>;
