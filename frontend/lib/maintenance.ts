export const MAINTENANCE_COOKIE = 'evgrid-preview';
export const PREVIEW_DURATION_SECONDS = 8 * 60 * 60;
export const maintenanceEnabled = process.env.MAINTENANCE_MODE === 'true';

const encoder = new TextEncoder();

function signingKey() {
  const secret = process.env.MAINTENANCE_SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function createPreviewToken() {
  const key = await signingKey();
  if (!key) return null;
  const expiry = String(Math.floor(Date.now() / 1000) + PREVIEW_DURATION_SECONDS);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(expiry)));
  const hex = Array.from(signature, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${expiry}.${hex}`;
}

export async function validPreviewToken(token?: string) {
  const match = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(token ?? '');
  if (!match || Number(match[1]) <= Date.now() / 1000) return false;
  const key = await signingKey();
  if (!key) return false;
  const signature = Uint8Array.from(match[2].match(/../g) ?? [], pair => Number.parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(match[1]));
}
