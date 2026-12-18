// Forge functions behind the Rovo agent, the skill and the MCP tools. Read-only.

import { appDeps, schemaReady } from '../app/deps';
import { explainCase, getUpdateEvidence, listUpdates, mapParameter, previewChange, type AnswerDeps } from './answers';
import type { ActionPayload } from './inputs';

type Answer = (deps: AnswerDeps, payload: ActionPayload) => Promise<object>;

const action = (answer: Answer) => async (payload: ActionPayload | undefined) => {
  try {
    if (!(await schemaReady())) return { error: 'Warrant is still setting up its database. Try again in a minute.' };
    return await answer(appDeps(undefined), payload ?? {});
  } catch (error) {
    console.error('Warrant action failed:', error);
    return { error: 'Warrant could not read the answer. Nothing was changed.' };
  }
};

export const listUpdatesAction = action(listUpdates);
export const updateEvidenceAction = action(getUpdateEvidence);
export const explainCaseAction = action(explainCase);
export const previewChangeAction = action(previewChange);
export const mapParameterAction = action(mapParameter);
