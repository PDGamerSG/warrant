import Resolver from '@forge/resolver';
import { evaluateUpdate } from '../engine/evaluate';
import { SAMPLE_UPDATES, sampleInput } from '../sample/aeb-sample';
import { readSchemaStatus, requestSchemaSetup } from '../setup/schema';
import { editableParameters, parsePreviewRequest } from '../view/edits';
import { toUpdateView } from '../view/update-view';

const resolver = new Resolver();

resolver.define('getSetupStatus', async () => ({ schema: await readSchemaStatus() }));

resolver.define('retrySchemaSetup', async () => {
  await requestSchemaSetup('retry');
  return { queued: true };
});

resolver.define('listSampleUpdates', async () => ({
  updates: SAMPLE_UPDATES.map((u) => ({ id: u.id, summary: u.summary, editable: editableParameters(u.id) })),
}));

resolver.define('previewSampleUpdate', async ({ payload }) => {
  const request = parsePreviewRequest(payload);
  if (!request.ok) return { error: request.error };
  const input = sampleInput(request.updateId, request.edits);
  return { view: toUpdateView(evaluateUpdate(input), input) };
});

export const handler = resolver.getDefinitions();
