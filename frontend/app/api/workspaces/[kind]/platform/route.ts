import { workspaceSession } from '@/lib/workspace-server';
import { platformFailure } from '@/lib/platform-server';
import { json, readBody, uuid } from '@/lib/partner-server';
type Context = { params: Promise<{ kind: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { kind } = await params; const { client, user } = await workspaceSession(request, kind);
    const [result, application] = await Promise.all([
      client.rpc('partner_platform_report', { partner_kind: kind }),
      client.from('partner_applications').select('testing_dataset_id').eq('user_id', user.id).eq('kind', kind).maybeSingle(),
    ]);
    if (result.error) throw result.error;
    // Test tools (sandbox payments, the Real/Test switch) are only for EV Grid test accounts.
    return json({ ...result.data, testing: !!application.data?.testing_dataset_id });
  } catch (error) { return platformFailure(error, 'payments'); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { kind } = await params; const { client } = await workspaceSession(request, kind); const body = await readBody(request);
    let result;
    if (body.action === 'publish') {
      if (typeof body.id !== 'string' || !uuid(body.id) || !Number.isInteger(body.version) || typeof body.published !== 'boolean' || body.existingStation != null && (!Number.isSafeInteger(body.existingStation) || body.existingStation < 1)) return json({ error: 'Invalid publication.' }, 400);
      result = await client.rpc('publish_partner_location', { location: body.id, expected_version: body.version, wants_public: body.published, existing_station: body.existingStation || null });
    } else if (['payment','refund','payout'].includes(body.action)) {
      if (typeof body.key !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(body.key) || !Number.isSafeInteger(body.amount) || body.amount < 1 || body.original != null && (!Number.isSafeInteger(body.original) || body.original < 1)) return json({ error: 'Invalid sandbox transaction.' }, 400);
      result = await client.rpc('sandbox_marketplace_entry', { action: body.action, amount_minor: body.amount, idempotency_key: body.key, original: body.original || null });
    } else return json({ error: 'Unsupported platform action.' }, 400);
    if (result.error) throw result.error; return json({ saved: true, result: result.data });
  } catch (error) { return platformFailure(error, 'listings'); }
}
