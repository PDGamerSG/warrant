import React from 'react';
import { Text, User } from '@forge/react';
import { CLOSED_ACCOUNT } from '../privacy/closed';

/** A person by account id. Jira supplies the name, unless the account was closed and its id erased. */
export function Person({ accountId }: { accountId: string }) {
  return accountId === CLOSED_ACCOUNT ? <Text>Closed account</Text> : <User accountId={accountId} />;
}
