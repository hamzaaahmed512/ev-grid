import { createClient } from './supabase/client';

/**
 * Whether a driver has been through the first-sign-in setup. Stored in the
 * Supabase user metadata so it follows the account across devices.
 */
export type DriverSetupStatus = 'completed' | 'skipped';

export const DRIVER_SETUP_KEY = 'driver_setup';
/** Hosts and station operators go through a shorter setup (no car), tracked separately. */
export const PARTNER_SETUP_KEY = 'partner_setup';

type Metadata = Record<string, unknown> | null | undefined;

/** True when the first-sign-in setup should be shown for this account. */
export function needsDriverSetup(metadata: Metadata, phone?: string | null, key: string = DRIVER_SETUP_KEY) {
  if (!metadata) return true;
  if (metadata[key]) return false;
  // Accounts that already filled in their profile before setup existed skip it.
  return !(phone || metadata.phone) || !metadata.city;
}

export function needsPartnerSetup(metadata: Metadata, phone?: string | null) {
  return needsDriverSetup(metadata, phone, PARTNER_SETUP_KEY);
}

export async function setDriverSetupStatus(status: DriverSetupStatus, key: string = DRIVER_SETUP_KEY): Promise<string | null> {
  try {
    const client = createClient();
    const { error } = await client.auth.updateUser({
      data: { [key]: status, [`${key}_at`]: new Date().toISOString() },
    });
    if (error) return error.message;
    // Server pages read the user from the session token, so issue a new one that carries the flag.
    await client.auth.refreshSession();
    return null;
  } catch (e) {
    return (e as Error)?.message || 'Please try again.';
  }
}

/** Only same-site paths, so ?next= can't send people to another site. */
export function safeNext(value: string | null | undefined, fallback = '/dashboard/driver') {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : fallback;
}
