import { adminPartnerSession, reviewFailure, reviewStatuses } from '@/lib/admin-partners';
import { json } from '@/lib/partner-server';

export async function GET(request: Request) {
  try {
    const { client } = await adminPartnerSession(request);
    const params = new URL(request.url).searchParams;
    const page = Math.max(1, Math.min(10000, Number(params.get('page')) || 1));
    if (!Number.isInteger(page)) return json({ error: 'Invalid page.' }, 400);
    const status = params.get('status') || '';
    const kind = params.get('kind') || '';
    if (status && !reviewStatuses.includes(status) || kind && !['host', 'station'].includes(kind)) return json({ error: 'Invalid filter.' }, 400);
    if (params.get('from') && params.get('to') && params.get('from')! > params.get('to')!) return json({ error: 'The start date must be before the end date.' }, 400);
    let query = client.from('partner_applications')
      .select('id,reference,kind,status,submitted_at,updated_at,data->legalName,data->businessName', { count: 'exact' })
      .neq('status', 'draft');
    if (status) query = query.eq('status', status);
    if (kind) query = query.eq('kind', kind);
    const search = (params.get('q') || '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().slice(0, 100);
    if (search) query = query.or(`reference.ilike.%${search}%,data->>legalName.ilike.%${search}%,data->>businessName.ilike.%${search}%`);
    for (const [key, op] of [['from', 'gte'], ['to', 'lte']] as const) {
      const value = params.get(key);
      if (!value) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) return json({ error: 'Choose a valid date.' }, 400);
      query = query[op]('submitted_at', value + (key === 'to' ? 'T23:59:59.999Z' : 'T00:00:00Z'));
    }
    const { data, count, error } = await query.order('submitted_at', { ascending: true }).order('id').range((page - 1) * 20, page * 20 - 1);
    if (error) throw error;
    return json({ applications: data, total: count, page, pageSize: 20 });
  } catch (error) { return reviewFailure(error); }
}
