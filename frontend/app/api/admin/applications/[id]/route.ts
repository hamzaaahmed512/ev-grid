import { adminPartnerSession, reviewFailure } from '@/lib/admin-partners';
import { json, readBody, uuid } from '@/lib/partner-server';
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { client, user } = await adminPartnerSession(request);
    const { id } = await params;
    if (!uuid(id)) return json({ error: 'Application not found.' }, 404);
    const result = await client.from('partner_applications')
      .select('*,verification_documents(*),partner_application_events(*),partner_asset_reviews(*),partner_workspace_resources(*,photos:partner_resource_photos(*))').eq('id', id).neq('status', 'draft').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return json({ error: 'Submitted application not found.' }, 404);
    let history = client.from('partner_review_audit').select('*').eq('application_id', id).order('id', { ascending: false }).limit(50);
    const before = new URL(request.url).searchParams.get('before');
    if (before) {
      if (!/^\d{1,18}$/.test(before)) return json({ error: 'Invalid history cursor.' }, 400);
      history = history.lt('id', before);
    }
    const audit = await history;
    if (audit.error) throw audit.error;
    return json({ application: result.data, audit: audit.data, hasMore: audit.data.length === 50, reviewerId: user.id });
  } catch (error) { return reviewFailure(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { client } = await adminPartnerSession(request);
    const { id } = await params;
    if (!uuid(id)) return json({ error: 'Application not found.' }, 404);
    const body = await readBody(request);
    if (!Number.isInteger(body.version) || typeof body.feedback !== 'string' || body.feedback.trim().length < 3 || body.feedback.length > 4000 ||
      !['under_review', 'information_required', 'approved', 'rejected', 'suspended', 'note', 'approve_asset', 'reject_asset'].includes(body.decision) ||
      body.asset != null && (typeof body.asset !== 'string' || !uuid(body.asset)) || body.safety != null && typeof body.safety !== 'boolean') {
      return json({ error: 'Choose an action and provide a reason of 3–4000 characters.' }, 400);
    }
    const result = await client.rpc('review_partner_application', {
      application: id, expected_version: body.version, decision: body.decision,
      feedback: body.feedback, asset: body.asset || null, safety: body.safety === true,
    });
    if (result.error) throw result.error;
    return json({ version: result.data });
  } catch (error) { return reviewFailure(error); }
}
