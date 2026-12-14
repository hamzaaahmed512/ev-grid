import { platformSession, platformFailure } from '@/lib/platform-server';
import { json, readBody } from '@/lib/partner-server';
export async function GET(request: Request) {
  try {
    const { client } = await platformSession(request);
    const page = Number(new URL(request.url).searchParams.get('page') || 1);
    if (!Number.isInteger(page) || page < 1 || page > 100000) return json({ error: 'Invalid page.' }, 400);
    const result = await client.rpc('read_platform_notifications', { requested_page: page });
    if (result.error) throw result.error; return json(result.data);
  } catch (error) { return platformFailure(error, 'notifications'); }
}
export async function POST(request: Request) {
  try {
    const { client } = await platformSession(request); const body = await readBody(request);
    if (body.id != null && (!Number.isSafeInteger(body.id) || body.id < 1)) return json({ error: 'Invalid notification.' }, 400);
    const result = await client.rpc('mark_platform_notifications', { notification: body.id || null });
    if (result.error) throw result.error; return json({ saved: true });
  } catch (error) { return platformFailure(error, 'notifications'); }
}
