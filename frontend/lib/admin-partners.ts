import { partnerSession, json } from './partner-server';
import { readRoles } from './roles';

export const reviewStatuses = ['pending', 'under_review', 'information_required', 'approved', 'rejected', 'suspended'];
export async function adminPartnerSession(request: Request) {
  const session = await partnerSession(request);
  const roles = await readRoles(session.client, session.user.id);
  if (!roles.includes('admin')) throw new Response('Administrator access required.', { status: 403 });
  return session;
}
export function reviewFailure(error: unknown) {
  if (error instanceof Response) return error;
  const code = (error as { code?: string })?.code;
  if (code === '42501') return json({ error: 'You cannot review this application. Another administrator must review your own application.' }, 403);
  if (code === 'P0002') return json({ error: 'Application or verification item not found.' }, 404);
  if (code === '40001') return json({ error: 'This application changed. Reload it before making another decision.' }, 409);
  if (code === '22023') return json({ error: 'This action is unavailable. Check the current status, enter a reason, and confirm safety where required.' }, 400);
  return json({ error: 'Reviews are temporarily unavailable. Check the Phase 3 database setup and try again.' }, 503);
}
