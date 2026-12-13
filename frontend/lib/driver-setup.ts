import { createClient } from './supabase/client';

/**
 * Whether a driver has been through the first-sign-in setup. Stored in the
 * Supabase user metadata so it follows the account across devices.
 */
export type DriverSetupStatus = 'completed' | 'skipped';

export const DRIVER_SETUP_KEY = 'driver_setup';

type Metadata = Record<string, unknown> | null | undefined;

/** True when the first-sign-in setup should be shown for this account. */
export function needsDriverSetup(metadata: Metadata, phone?: string | null) {
  if (!metadata) return true;
  if (metadata[DRIVER_SETUP_KEY]) return false;
  // Accounts that already filled in their profile before setup existed skip it.
  return !(phone || metadata.phone) || !metadata.city;
}

export async function setDriverSetupStatus(status: DriverSetupStatus): Promise<string | null> {
  try {
    const { error } = await createClient().auth.updateUser({
      data: { [DRIVER_SETUP_KEY]: status, [`${DRIVER_SETUP_KEY}_at`]: new Date().toISOString() },
    });
    return error ? error.message : null;
  } catch (e) {
    return (e as Error)?.message || 'Please try again.';
  }
}

/** Only same-site paths, so ?next= can't send people to another site. */
export function safeNext(value: string | null | undefined, fallback = '/dashboard/driver') {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : fallback;
}
