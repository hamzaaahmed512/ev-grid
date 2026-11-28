import { partnerSession, json } from './partner-server';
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
  if (code === '42501') return json({ error: 'Access denied. An active approved application is required to manage new resources.' }, 403);
  if (code === 'P0002') return json({ error: 'This item was not found.' }, 404);
  if (code === '40001' || code === '40P01') return json({ error: 'This item changed in another tab or review. Reload before saving.' }, 409);
  if (['22023', '22P02', '22007', '22008'].includes(code || '')) return json({ error: 'Check the required fields, equipment, dates and availability.' }, 400);
  if (code === '23P01' || code === '23514') return json({ error: 'This change conflicts with a reservation or partner availability. Existing bookings must be honored or cancelled first.' }, 409);
  return json({ error: 'Partner management is temporarily unavailable. Check the Phase 4 migration and try again.' }, 503);
}
