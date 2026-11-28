import { workspaceSession, workspaceFailure } from '@/lib/workspace-server';
import { json } from '@/lib/partner-server';
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  try {
    const { kind } = await params;
    const { client } = await workspaceSession(request, kind);
    const query = new URL(request.url).searchParams;
    const station = Number(query.get('station'));
    const month = query.get('month') || '';
    if (!Number.isInteger(station) || station < 1 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'Invalid calendar month or station.' }, 400);
    const [year, number] = month.split('-').map(Number);
    if (year < 2000 || year > 2200) return json({ error: 'Choose a month between 2000 and 2200.' }, 400);
    const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
    const result = await client.rpc('read_partner_calendar_bookings', { partner_kind: kind, station, starts: `${month}-01T00:00:00+05:00`, ends: `${next}T00:00:00+05:00` });
    if (result.error) throw result.error;
    return json(result.data);
  } catch (error) { return workspaceFailure(error); }
}
