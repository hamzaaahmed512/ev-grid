import { workspaceSession } from '@/lib/workspace-server';
import { platformFailure } from '@/lib/platform-server';
import { json, readBody, uuid } from '@/lib/partner-server';
type Context = { params: Promise<{ kind: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { kind } = await params; const { client } = await workspaceSession(request, kind);
    const result = await client.rpc('partner_platform_report', { partner_kind: kind });
    if (result.error) throw result.error; return json(result.data);
  } catch (error) { return platformFailure(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { kind } = await params; const { client } = await workspaceSession(request, kind); const body = await readBody(request);
    let result;
    if (body.action === 'publish') {
      if (typeof body.id !== 'string' || !uuid(body.id) || !Number.isInteger(body.version) || typeof body.published !== 'boolean' || body.existingStation != null && (!Number.isSafeInteger(body.existingStation) || body.existingStation < 1)) return json({ error: 'Invalid publication.' }, 400);
      result = await client.rpc('publish_partner_location', { location: body.id, expected_version: body.version, wants_public: body.published, existing_station: body.existingStation || null });
      if (result.error && ['22023', '42501', '23514'].includes(result.error.code || '')) {
        const message = result.error.message === 'Approved partner, location and safety evidence required'
          ? 'This location can’t be published. Check it’s enabled and hasn’t been taken down by EV Grid.'
          : result.error.message === 'Verify and enable at least one charger first' ? 'Add and enable at least one charger at this location first.' : result.error.message;
        return json({ error: message }, result.error.code === '42501' ? 403 : 400);
      }
    } else if (['payment','refund','payout'].includes(body.action)) {
      if (typeof body.key !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(body.key) || !Number.isSafeInteger(body.amount) || body.amount < 1 || body.original != null && (!Number.isSafeInteger(body.original) || body.original < 1)) return json({ error: 'Invalid sandbox transaction.' }, 400);
      result = await client.rpc('sandbox_marketplace_entry', { action: body.action, amount_minor: body.amount, idempotency_key: body.key, original: body.original || null });
    } else return json({ error: 'Unsupported platform action.' }, 400);
    if (result.error) throw result.error; return json({ saved: true, result: result.data });
  } catch (error) { return platformFailure(error); }
}
