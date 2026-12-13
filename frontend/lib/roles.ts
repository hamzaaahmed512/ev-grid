import type { SupabaseClient } from '@supabase/supabase-js';

export const accountRoles = ['driver', 'host', 'station_operator', 'admin'] as const;
export type AccountRole = typeof accountRoles[number];

/** One account opens one portal, including accounts with legacy grants. */
export function portalRole(roles: readonly string[]): AccountRole | null {
  return (['admin', 'station_operator', 'host', 'driver'] as const).find(role => roles.includes(role)) || null;
}

/** Query as the authenticated user: RLS exposes only their own grants. */
export async function readRoles(client: SupabaseClient, userId: string): Promise<AccountRole[]> {
  const { data, error } = await client.from('user_roles')
    .select('role').eq('user_id', userId).is('revoked_at', null);
  if (error) throw new Error('Account permissions could not be loaded. Please try again.');
  const role = portalRole((data || []).map((row: { role: string }) => row.role));
  return role ? [role] : [];
}

export function workspaceRole(role: string): AccountRole {
  return role === 'business' ? 'station_operator' : role as AccountRole;
}

const ROLE_CACHE_MS = 30_000;
const roleCache = new Map<string, { roles: AccountRole[]; expires: number }>();

/**
 * readRoles() with a short per-server-instance memory cache, for routing
 * decisions (middleware, portal pages, navigation) that run on every request.
 * A granted or revoked role takes effect within 30 seconds. Admin and partner
 * actions that change data keep calling readRoles() directly.
 */
export async function readRolesCached(client: SupabaseClient, userId: string): Promise<AccountRole[]> {
  const hit = roleCache.get(userId);
  if (hit && hit.expires > Date.now()) return hit.roles;
  const roles = await readRoles(client, userId);
  if (roleCache.size > 5_000) roleCache.clear();
  roleCache.set(userId, { roles, expires: Date.now() + ROLE_CACHE_MS });
  return roles;
}
