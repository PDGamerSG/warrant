// Forge functions behind the Rovo agent, the skill and the MCP tools, and the step in Jira automation rules.

import { NeedsAuthenticationError } from '@forge/api';
import { appDeps, schemaReady } from '../app/deps';
import { ruleStep } from '../updates/rule-step';
import { assessChange, checkReleaseAnswer, commentAnswer, compareWays, createRetestTasks, explainCase, getTestPlan, getUpdateEvidence, listUpdates, mapParameter, planRetestTasks, previewChange, trackChange, type AnswerDeps } from './answers';
import { words, type ActionPayload } from './inputs';

type Answer = (deps: AnswerDeps, payload: ActionPayload) => Promise<object>;

/** The user's account id: in the function context, or in the payload's context. */
const accountOf = (p: ActionPayload | undefined): string | undefined => {
  const id = (p?.context as { accountId?: unknown } | undefined)?.accountId;
  return typeof id === 'string' ? id : undefined;
};

const NOTHING_CHANGED = 'Warrant could not read the answer. Nothing was changed.';
const LOOK_FIRST = 'Warrant could not finish this. Part of it may be done: open the work item or Warrant and look before trying again.';

const action = (answer: Answer, onError = NOTHING_CHANGED) => async (payload: ActionPayload | undefined, context?: { accountId?: string; principal?: { accountId?: string } }) => {
  try {
    if (!(await schemaReady())) return { error: 'Warrant is still setting up its database. Try again in a minute.' };
    return await answer(appDeps(context?.principal?.accountId ?? context?.accountId ?? accountOf(payload)), payload ?? {});
  } catch (error) {
    if (error instanceof NeedsAuthenticationError) throw error;
    console.error('Warrant action failed:', error);
    return { error: onError };
  }
};

export const listUpdatesAction = action(listUpdates);
export const updateEvidenceAction = action(getUpdateEvidence);
export const explainCaseAction = action(explainCase);
export const previewChangeAction = action(previewChange);
export const mapParameterAction = action(mapParameter);
export const assessChangeAction = action(assessChange);
export const trackChangeAction = action(trackChange, LOOK_FIRST);
export const commentAnswerAction = action(commentAnswer, LOOK_FIRST);
export const checkReleaseAction = action(checkReleaseAnswer);
export const compareWaysAction = action(compareWays);
export const testPlanAction = action(getTestPlan);
export const planRetestTasksAction = action(planRetestTasks);
export const createRetestTasksAction = action(createRetestTasks, LOOK_FIRST);

/** Behind the automation step. A rule stops and shows its owner the message only for errors in this form. */
export async function ruleStepAction(payload: ActionPayload | undefined, context?: { accountId?: string; principal?: { accountId?: string } }) {
  const stop = (message: string) => ({ errors: [{ message }] });
  const key = words(payload?.workItem);
  if (!/^[A-Za-z0-9_]+-\d+$|^\d+$/.test(key)) return stop(`"${key}" is not a work item key. Use {{issue.key}} in the rule.`);
  try {
    if (!(await schemaReady())) return stop('Warrant is still setting up its database. Open Warrant once in the Apps menu.');
    return await ruleStep(appDeps(context?.principal?.accountId ?? context?.accountId), key);
  } catch (error) {
    if (error instanceof NeedsAuthenticationError) throw error;
    console.error('Warrant rule step failed:', error);
    return stop(error instanceof Error ? error.message : 'Warrant could not read the work item.');
  }
}
