import { partnerSession, json } from './partner-server';
import { friendlyDbMessage } from './friendly-errors';
import { readRoles } from './roles';
export async function workspaceSession(request: Request, kind: string) {
  if (!['host', 'station'].includes(kind)) throw new Response('Workspace not found.', { status: 404 });
  const session = await partnerSession(request);
  if (!(await readRoles(session.client, session.user.id)).includes(kind === 'host' ? 'host' : 'station_operator')) throw new Response('An approved partner role is required.', { status: 403 });
  return session;
}
export function workspaceFailure(error: unknown) {
  if (error instanceof Response) return error;
  const code = (error as { code?: string })?.code;
  const specific = friendlyDbMessage(error);
  if (code === '42501') return json({ error: specific || 'You don’t have access to this. Your partner application needs to be approved and active.' }, 403);
  if (code === 'P0002') return json({ error: specific || 'We couldn’t find this item. It may have been removed.' }, 404);
  if (code === '40001' || code === '40P01') return json({ error: 'This was changed in another tab or by EV Grid. Reload the page and try again.' }, 409);
  if (['22023', '22P02', '22007', '22008', 'P0001'].includes(code || '')) return json({ error: specific || 'Some details aren’t valid. Check the highlighted fields, dates and times, then try again.' }, 400);
  if (code === '23P01' || code === '23514') return json({ error: specific || 'This clashes with an existing reservation or your opening hours. Move or cancel the reservation first.' }, 409);
  return json({ error: 'Your partner portal isn’t available right now. Please try again in a moment.' }, 503);
}
