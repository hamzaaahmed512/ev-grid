import { createClient } from './supabase/server';
import { json } from './partner-server';
import { getVerifiedUser } from '@/lib/supabase/verified-user';
export async function platformSession(request: Request) {
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && origin && origin !== new URL(request.url).origin) throw new Response('Invalid request origin.', { status: 403 });
  const client = await createClient();
  const user = await getVerifiedUser(client);
  if (!user) throw new Response('Please sign in to continue.', { status: 401 });
  return { client, user };
}
export function platformFailure(error: unknown) {
  if (error instanceof Response) return error;
  const code = (error as { code?: string }).code;
  if (code === '42501') return json({ error: 'This action requires an eligible reservation or approved account.' }, 403);
  if (['23505','23514','40001','40P01','23P01'].includes(code || '')) return json({ error: 'This item changed or the action conflicts with an existing record. Reload and try again.' }, 409);
  if (['22023','22P02'].includes(code || '')) return json({ error: 'Check the selected action, rating and amount.' }, 400);
  return json({ error: 'Charging services are temporarily unavailable. Please try again shortly.' }, 503);
}
