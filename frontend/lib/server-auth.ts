import { cache } from 'react';
import { createClient } from './supabase/server';
import { readRoles, type AccountRole } from './roles';

/**
 * Per-request memoized auth helpers.
 *
 * A layout and its page render in the same server request. Wrapping these
 * lookups in React.cache() means getUser()/readRoles() run once instead of once
 * per component, without weakening the checks.
 */
export const getServerUser = cache(async () => {
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  return user;
});

export const getServerRoles = cache(
  async (userId: string): Promise<AccountRole[]> => {
    const client = await createClient();
    return readRoles(client, userId);
  }
);
