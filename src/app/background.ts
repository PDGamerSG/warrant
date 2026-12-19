// Forge functions that run without the page: the workflow rule and the daily check.

import { workflowAnswer } from '../updates/gate';
import { dailyCheck } from '../updates/watch';
import { appDeps, schemaReady } from './deps';

/** Behind `jira:workflowValidator`. Jira calls it for every transition the rule was added to. */
export async function evidenceGate(args: { issue?: { id?: string | number } } | undefined) {
  try {
    if (!(await schemaReady())) return { result: true };
    return await workflowAnswer(appDeps(undefined).store, args);
  } catch (error) {
    console.error('Warrant workflow rule failed:', error);
    // The rule was added to stop unfinished updates, so without an answer it stops.
    return { result: false, errorMessage: 'Warrant could not check the evidence. Try again in a minute.' };
  }
}

/** Behind `scheduledTrigger`, once a day. */
export async function dailyCheckTrigger(): Promise<void> {
  if (!(await schemaReady())) return;
  const report = await dailyCheck(appDeps(undefined));
  console.log(`Warrant daily check: ${report.checked} updates, ${report.commented.length} comments, ${report.failed.length} not checked.`);
}
