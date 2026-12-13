import { cache } from 'react';
import { createClient } from './supabase/server';
import { readRolesCached, type AccountRole } from './roles';
import { getVerifiedUser } from './supabase/verified-user';

/**
 * Per-request memoized auth helpers.
 *
 * A layout and its page render in the same server request. Wrapping these
 * lookups in React.cache() means getUser()/readRoles() run once instead of once
 * per component, without weakening the checks.
 */
export const getServerUser = cache(async () => getVerifiedUser(await createClient()));

export const getServerRoles = cache(
  async (userId: string): Promise<AccountRole[]> => {
    const client = await createClient();
    return readRolesCached(client, userId);
  }
);
