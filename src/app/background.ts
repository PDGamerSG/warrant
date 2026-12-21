// Forge functions that run without the page: the workflow rule and the daily check,
// which also reports the stored accounts to Atlassian.

import { privacy } from '@forge/api';
import { reportAccounts } from '../privacy/accounts';
import { workflowAnswer } from '../updates/gate';
import { dailyCheck } from '../updates/watch';
import { appDeps, schemaReady } from './deps';

/** Behind both `jira:workflowValidator` modules. Jira calls one for every transition its rule was added to. */
const gate = (strict: boolean) => async (args: { issue?: { id?: string | number } } | undefined) => {
  try {
    if (!(await schemaReady())) return { result: true };
    const { store, jira } = appDeps(undefined);
    return await workflowAnswer(store, args, strict, jira);
  } catch (error) {
    console.error('Warrant workflow rule failed:', error);
    // The rule was added to stop unfinished updates, so without an answer it stops.
    return { result: false, errorMessage: 'Warrant could not check the evidence. Try again in a minute.' };
  }
};

export const evidenceGate = gate(false);
/** The same, plus the second signature. */
export const signedGate = gate(true);

/** Behind `scheduledTrigger`, once a day. One half failing must not stop the other. */
export async function dailyCheckTrigger(): Promise<void> {
  if (!(await schemaReady())) return;
  const deps = appDeps(undefined);
  // First, because Atlassian requires it: a very long check must not keep it from running.
  try {
    const { reported, erased } = await reportAccounts(deps, privacy.reportPersonalData);
    console.log(`Warrant account report: ${reported} reported, ${erased} erased.`);
  } catch (error) {
    // Atlassian's refusals arrive as a response, not as an error.
    console.error('Warrant account report failed:', (error as { status?: number }).status ?? error);
  }
  try {
    const report = await dailyCheck(deps);
    console.log(`Warrant daily check: ${report.checked} updates, ${report.commented.length} comments, ${report.failed.length} not checked.`);
  } catch (error) {
    console.error('Warrant daily check failed:', error);
  }
}
