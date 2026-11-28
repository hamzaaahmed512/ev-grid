import { adminPartnerSession, reviewFailure } from '@/lib/admin-partners';
import { json, uuid, privateStorage } from '@/lib/partner-server';

// POST: link issuance is audited and protected by the same-origin mutation check.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { client } = await adminPartnerSession(request);
    const { id } = await params;
    const document = new URL(request.url).searchParams.get('document') || '';
    if (!uuid(id) || !uuid(document)) return json({ error: 'Document not found.' }, 404);
    if (new URL(request.url).searchParams.get('workspace') === '1') {
      const photo = await client.from('partner_resource_photos').select('id,path,mime,resource:partner_workspace_resources!inner(application_id)').eq('id', document).eq('resource.application_id', id).maybeSingle();
      if (photo.error) throw photo.error;
      if (!photo.data) return json({ error: 'Photo not found.' }, 404);
      const audit = await client.rpc('audit_partner_workspace_photo', { photo: document, application: id });
      if (audit.error) throw audit.error;
      const signed = await privateStorage().createSignedUrl(photo.data.path, 60);
      if (signed.error) throw signed.error;
      return json({ url: signed.data.signedUrl, mime: photo.data.mime });
    }
    const result = await client.from('verification_documents').select('id,path,mime').eq('application_id', id).eq('id', document).maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return json({ error: 'Document not found.' }, 404);
    const audit = await client.rpc('audit_partner_document_access', { document });
    if (audit.error) throw audit.error;
    const signed = await privateStorage().createSignedUrl(result.data.path, 60, { download: result.data.mime === 'application/pdf' });
    if (signed.error) throw signed.error;
    return json({ url: signed.data.signedUrl, mime: result.data.mime });
  } catch (error) { return reviewFailure(error); }
}
