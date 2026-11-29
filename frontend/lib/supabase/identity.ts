import type { SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';

/**
 * Resolve the Supabase Auth user to the application's `public.users` row.
 *
 * The vehicles / bookings / charging_sessions tables reference users(id)
 * (an integer) while Supabase Auth identities are UUIDs. A database trigger
 * (`handle_new_user`) provisions the row when a new auth user is created;
 * this helper resolves that trusted link without reading the private profile
 * table directly, so API routes can scope data with `.eq('user_id', legacyUserId)`.
 */
export async function getLegacyUserId(
  supabase: SupabaseClient,
  user: SupabaseUser,
): Promise<number | null> {
  // The private legacy profile table need not expose any rows to a browser.
  // This trusted, zero-argument RPC resolves auth.uid() inside PostgreSQL.
  // Never accept a target user ID or reconcile identities by email here.
  const direct = await supabase.rpc('current_app_user_id');
  if (!direct.error && Number.isSafeInteger(direct.data) && direct.data > 0) return direct.data;

  // Provisioning and legacy reconciliation belong to the trusted DB trigger.
  // Never update an identity link by an email supplied through a browser session.
  return null;
}
