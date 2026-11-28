import type { SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';

/**
 * Resolve the Supabase Auth user to the application's `public.users` row.
 *
 * The vehicles / bookings / charging_sessions tables reference users(id)
 * (an integer) while Supabase Auth identities are UUIDs. A database trigger
 * (`handle_new_user`) provisions the row when a new auth user is created;
 * this helper resolves the link (and repairs it for pre-trigger accounts)
 * so API routes can scope data with `.eq('user_id', legacyUserId)`.
 */
export async function getLegacyUserId(
  supabase: SupabaseClient,
  user: SupabaseUser,
): Promise<number | null> {
  // 1. Direct link via supabase_uid (provisioned by the DB trigger)
  const direct = await supabase
    .from('users')
    .select('id')
    .eq('supabase_uid', user.id)
    .maybeSingle();

  if (direct.data?.id) return direct.data.id as number;

  // Provisioning and legacy reconciliation belong to the trusted DB trigger.
  // Never update an identity link by an email supplied through a browser session.
  return null;
}
