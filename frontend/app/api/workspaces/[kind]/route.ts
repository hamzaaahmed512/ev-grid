import { workspaceSession, workspaceFailure } from '@/lib/workspace-server';
import { json, readBody, uuid } from '@/lib/partner-server';
import { friendlyDbMessage } from '@/lib/friendly-errors';
type Context = { params: Promise<{ kind: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { kind } = await params;
    const { client, user } = await workspaceSession(request, kind);
    const query = new URL(request.url).searchParams;
    const page = Number(query.get('page') || 1);
    const station = query.get('station') ? Number(query.get('station')) : null;
    const status = query.get('status') || null;
    if (!Number.isInteger(page) || page < 1 || page > 100000 || station !== null && (!Number.isInteger(station) || station < 1) || status && !['REQUESTED', 'CONFIRMED', 'IN_PROGRESS', 'CANCELLED', 'COMPLETED', 'ACTIVE'].includes(status)) return json({ error: 'Invalid booking filters.' }, 400);
    const [resources, calendars, operations, application, publications] = await Promise.all([
      client.from('partner_workspace_resources').select('*,review:partner_asset_reviews(id,unit_key,status,safety_verified),photos:partner_resource_photos(id,filename,mime,size,is_listing_photo,is_primary)').eq('owner_id', user.id).eq('partner_kind', kind).order('created_at'),
      client.from('partner_calendars').select('*').eq('owner_id', user.id).eq('partner_kind', kind),
      client.rpc('read_partner_operations', { partner_kind: kind, requested_page: page, station_filter: station, status_filter: status }),
      client.from('partner_applications').select('id,status,verification_documents(id,kind,filename,mime,size,unit_serial)').eq('user_id', user.id).eq('kind', kind).maybeSingle(),
      client.from('partner_publications').select('resource_id,station_id,published'),
    ]);
    for (const result of [resources, calendars, operations, application, publications]) if (result.error) throw result.error;
    return json({ publications: publications.data, resources: resources.data, calendars: calendars.data, operations: operations.data, application: application.data });
  } catch (error) { return workspaceFailure(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { kind } = await params;
    const { client } = await workspaceSession(request, kind);
    const body = await readBody(request);
    let result;
    if (body.action === 'resource') {
      if (body.id != null && (typeof body.id !== 'string' || !uuid(body.id)) || body.parent != null && (typeof body.parent !== 'string' || !uuid(body.parent)) || !Number.isInteger(body.version) || !['location', 'charger'].includes(body.type) || typeof body.enabled !== 'boolean' || typeof body.manualStatus !== 'string') return json({ error: 'Invalid resource.' }, 400);
      result = await client.rpc('save_partner_resource', { partner_kind: kind, resource: body.id || null, expected_version: body.version, resource_type: body.type, parent: body.parent || null, payload: body.data, is_enabled: body.enabled, manual_state: body.manualStatus });
    } else if (body.action === 'calendar') {
      if (body.resource != null && (typeof body.resource !== 'string' || !uuid(body.resource)) || body.station != null && (!Number.isInteger(body.station) || body.station < 1) || !Number.isInteger(body.version) || !Array.isArray(body.week) || !Array.isArray(body.blocks)) return json({ error: 'Invalid calendar.' }, 400);
      result = await client.rpc('save_partner_calendar', { partner_kind: kind, resource: body.resource || null, station: body.station || null, expected_version: body.version, weekly: body.week, blocked: body.blocks });
    } else if (body.action === 'booking') {
      if (!Number.isInteger(body.booking) || body.booking < 1 || !['accept', 'reject', 'cancel'].includes(body.decision) || typeof body.status !== 'string' || typeof body.reason !== 'string' || body.reason.trim().length < 3 || body.reason.length > 1000) return json({ error: 'Choose a booking action and enter a reason.' }, 400);
      result = await client.rpc('partner_booking_action', { partner_kind: kind, booking: body.booking, expected_status: body.status, decision: body.decision, reason: body.reason });
    } else if (body.action === 'progress') {
      const energy = body.energy == null ? null : Number(body.energy), amount = body.amount == null ? null : Number(body.amount);
      if (!Number.isInteger(body.booking) || body.booking < 1 || !['start', 'complete', 'no_show'].includes(body.decision) || typeof body.status !== 'string' || body.note != null && (typeof body.note !== 'string' || body.note.length > 900)
        || energy !== null && !Number.isFinite(energy) || amount !== null && !Number.isFinite(amount)) return json({ error: 'Invalid reservation update.' }, 400);
      result = await client.rpc('partner_booking_progress', { partner_kind: kind, booking: body.booking, expected_status: body.status, decision: body.decision, energy_kwh: energy, amount_pkr: amount, note: body.note || null });
      if (result.error?.code === '22023') return json({ error: result.error.message }, 400);
    } else return json({ error: 'Unsupported action.' }, 400);
    if (result.error) throw result.error;
    let listing: 'updated' | 'needs_attention' | undefined, listingMessage: string | undefined;
    if (body.action === 'resource') {
      // Approved partners don't wait for review: keep a live listing in step with the edit.
      const location = body.type === 'location' ? (result.data as string) : body.parent as string;
      const published = await client.from('partner_publications').select('published').eq('resource_id', location).maybeSingle();
      if (published.data?.published) {
        const current = await client.from('partner_workspace_resources').select('version').eq('id', location).maybeSingle();
        const sync = current.data ? await client.rpc('publish_partner_location', { location, expected_version: current.data.version, wants_public: true, existing_station: null }) : null;
        if (sync && !sync.error) listing = 'updated';
        else { listing = 'needs_attention'; listingMessage = friendlyDbMessage(sync?.error); }
      }
    }
    return json({ saved: true, result: result.data, listing, listingMessage });
  } catch (error) { return workspaceFailure(error); }
}
