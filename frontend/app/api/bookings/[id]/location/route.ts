import { platformSession, platformFailure } from '@/lib/platform-server';
import { json } from '@/lib/partner-server';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { client } = await platformSession(request); const booking = Number((await params).id);
    if (!Number.isSafeInteger(booking) || booking < 1) return json({ error: 'Invalid reservation.' }, 400);
    const result = await client.rpc('reservation_private_location', { booking });
    if (result.error) throw result.error; return json(result.data);
  } catch (error) { return platformFailure(error, 'stations'); }
}
