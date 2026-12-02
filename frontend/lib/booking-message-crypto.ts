import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

type Context = { booking: number; sender: string; id: string };

export function bookingMessageKey() {
  const encoded = process.env.BOOKING_MESSAGE_KEY ?? '';
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    throw new Error('BOOKING_MESSAGE_KEY must be a base64-encoded 32-byte key.');
  }
  return key;
}

function associatedData({ booking, sender, id }: Context) {
  return Buffer.from(JSON.stringify(['booking-message-v1', booking, sender, id]));
}

export function sealBookingMessage(key: Buffer, body: string, context: Context) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(associatedData(context));
  const ciphertext = Buffer.concat([cipher.update(body, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

export function openBookingMessage(key: Buffer, sealed: string, context: Context) {
  const payload = Buffer.from(sealed, 'base64');
  if (payload.length < 29) throw new Error('Invalid encrypted message.');
  const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12));
  decipher.setAAD(associatedData(context));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8');
}
