import type { SupabaseClient } from '@supabase/supabase-js';

export const accountRoles = ['driver', 'host', 'station_operator', 'admin'] as const;
export type AccountRole = typeof accountRoles[number];

/** Query as the authenticated user: RLS exposes only their own grants. */
export async function readRoles(client: SupabaseClient, userId: string): Promise<AccountRole[]> {
  const { data, error } = await client.from('user_roles')
    .select('role').eq('user_id', userId).is('revoked_at', null);
  if (error) throw new Error('Account permissions could not be loaded. Please try again.');
  return (data || []).map((row: { role: string }) => row.role)
    .filter((role: string): role is AccountRole => accountRoles.includes(role as AccountRole));
}

export function workspaceRole(role: string): AccountRole {
  return role === 'business' ? 'station_operator' : role as AccountRole;
}
