// Forge functions behind the Rovo agent, the skill and the MCP tools.

import { NeedsAuthenticationError } from '@forge/api';
import { appDeps, schemaReady } from '../app/deps';
import { assessChange, checkReleaseAnswer, compareWays, createRetestTasks, explainCase, getTestPlan, getUpdateEvidence, listUpdates, mapParameter, planRetestTasks, previewChange, trackChange, type AnswerDeps } from './answers';
import type { ActionPayload } from './inputs';

type Answer = (deps: AnswerDeps, payload: ActionPayload) => Promise<object>;

/** The user's account id: in the function context, or in the payload's context. */
const accountOf = (p: ActionPayload | undefined): string | undefined => {
  const id = (p?.context as { accountId?: unknown } | undefined)?.accountId;
  return typeof id === 'string' ? id : undefined;
};

const action = (answer: Answer) => async (payload: ActionPayload | undefined, context?: { accountId?: string; principal?: { accountId?: string } }) => {
  try {
    if (!(await schemaReady())) return { error: 'Warrant is still setting up its database. Try again in a minute.' };
    return await answer(appDeps(context?.principal?.accountId ?? context?.accountId ?? accountOf(payload)), payload ?? {});
  } catch (error) {
    if (error instanceof NeedsAuthenticationError) throw error;
    console.error('Warrant action failed:', error);
    return { error: 'Warrant could not read the answer. Nothing was changed.' };
  }
};

export const listUpdatesAction = action(listUpdates);
export const updateEvidenceAction = action(getUpdateEvidence);
export const explainCaseAction = action(explainCase);
export const previewChangeAction = action(previewChange);
export const mapParameterAction = action(mapParameter);
export const assessChangeAction = action(assessChange);
export const trackChangeAction = action(trackChange);
export const checkReleaseAction = action(checkReleaseAnswer);
export const compareWaysAction = action(compareWays);
export const testPlanAction = action(getTestPlan);
export const planRetestTasksAction = action(planRetestTasks);
export const createRetestTasksAction = action(createRetestTasks);
