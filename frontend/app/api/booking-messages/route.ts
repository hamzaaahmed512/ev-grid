import { createClient } from '@supabase/supabase-js';
import { bookingMessageKey, openBookingMessage, sealBookingMessage } from '@/lib/booking-message-crypto';
import { json, uuid } from '@/lib/partner-server';
import { platformFailure, platformSession } from '@/lib/platform-server';

export const runtime = 'nodejs';

type EncryptedMessage = { id: string; sender_id: string; sealed_body: string; created_at: string };

async function exchange(request: Request) {
  try {
    const { user } = await platformSession(request);
    const booking = Number(new URL(request.url).searchParams.get('booking'));
    if (!Number.isInteger(booking) || booking < 1 || booking > 2_147_483_647) {
      return json({ error: 'Choose a valid reservation.' }, 400);
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) throw new Error('Booking message storage is unavailable.');
    const key = bookingMessageKey();

    let submission: { message_id: string; ciphertext: string } | undefined;
    if (request.method === 'POST') {
      const input = await request.json().catch(() => null);
      const text = typeof input?.text === 'string' ? input.text.trim() : '';
      const id = typeof input?.id === 'string' ? input.id.toLowerCase() : '';
      if (!text || text.length > 1000 || !uuid(id)) {
        return json({ error: 'Enter a message between 1 and 1,000 characters.' }, 400);
      }
      submission = { message_id: id, ciphertext: sealBookingMessage(key, text, { booking, sender: user.id, id }) };
    }

    const client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await client.rpc('booking_message_exchange', {
      actor: user.id, reservation: booking, ...submission,
    });
    if (error?.code === '42501') return json({ error: 'This reservation conversation is unavailable to your account.' }, 403);
    if (error) throw error;

    const messages = ((data ?? []) as EncryptedMessage[]).reverse().map(message => ({
      id: message.id,
      fromMe: message.sender_id === user.id,
      sentAt: message.created_at,
      text: openBookingMessage(key, message.sealed_body, {
        booking, sender: message.sender_id, id: message.id,
      }),
    }));
    return json({ messages });
  } catch (error) {
    return platformFailure(error, 'messages');
  }
}

export const GET = exchange;
export const POST = exchange;
