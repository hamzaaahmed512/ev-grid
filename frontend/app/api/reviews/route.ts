import { readRoles } from '@/lib/roles';
import { createClient } from '@/lib/supabase/server';
import { platformSession, platformFailure } from '@/lib/platform-server';
import { json, readBody } from '@/lib/partner-server';
export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams; const station = Number(query.get('station')), page = Number(query.get('page') || 1);
    if (!Number.isSafeInteger(station) || station < 1 || !Number.isInteger(page) || page < 1 || page > 100000) return json({ error: 'Invalid review filters.' }, 400);
    const client = await createClient(); const result = await client.rpc('public_station_reviews', { station, requested_page: page });
    if (result.error) throw result.error; return json(result.data);
  } catch (error) { return platformFailure(error); }
}
export async function POST(request: Request) {
  try {
    const { client,user } = await platformSession(request); const body = await readBody(request);
    if (typeof body.comment !== 'string' || body.comment.trim().length < 3 || body.comment.length > 2000) return json({ error: 'Enter 3–2000 characters.' }, 400);
    if(body.action==='create'&&!(await readRoles(client,user.id)).includes('driver'))return json({error:'Only driver accounts can submit a reservation review.'},403);
    let result;
    if (body.action === 'create' && Number.isSafeInteger(body.booking) && body.booking > 0 && Number.isInteger(body.rating) && body.rating >= 1 && body.rating <= 5) {
      result = await client.rpc('write_station_review', { booking: body.booking, stars: body.rating, comment: body.comment });
    } else if (['reply','report','hide','restore'].includes(body.action) && Number.isSafeInteger(body.id) && body.id > 0) {
      result = await client.rpc('act_station_review', { review: body.id, decision: body.action, comment: body.comment });
    } else return json({ error: 'Invalid review action.' }, 400);
    if (result.error) throw result.error; return json({ saved: true });
  } catch (error) { return platformFailure(error); }
}
