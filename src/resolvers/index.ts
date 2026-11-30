import Resolver from '@forge/resolver';
import { readSchemaStatus, requestSchemaSetup } from '../setup/schema';

const resolver = new Resolver();

resolver.define('getSetupStatus', async () => ({ schema: await readSchemaStatus() }));

resolver.define('retrySchemaSetup', async () => {
  await requestSchemaSetup('retry');
  return { queued: true };
});

export const handler = resolver.getDefinitions();
