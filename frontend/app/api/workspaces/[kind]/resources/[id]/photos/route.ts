import { workspaceSession, workspaceFailure } from '@/lib/workspace-server';
import { json, privateStorage, uuid } from '@/lib/partner-server';
import { verifiedFileType } from '@/lib/partner-schema';
import sharp from 'sharp';
type Context = { params: Promise<{ kind: string; id: string }> };
export const runtime = 'nodejs';
async function resourceSession(request: Request, context: Context) {
  const { kind, id } = await context.params;
  const session = await workspaceSession(request, kind);
  if (!uuid(id)) throw new Response('Resource not found.', { status: 404 });
  const result = await session.client.from('partner_workspace_resources').select('id,version,resource_type').eq('id', id).eq('owner_id', session.user.id).eq('partner_kind', kind).maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new Response('Resource not found.', { status: 404 });
  return { ...session, resource: result.data };
}
export async function POST(request: Request, context: Context) {
  try {
    const { client, user, resource } = await resourceSession(request, context);
    const form = await request.formData();
    const file = form.get('file');
    const version = Number(form.get('version'));
    if (version !== resource.version) return json({ error: 'Resource changed. Reload first.' }, 409);
    if (!(file instanceof File) || file.size < 1 || file.size > 4194304) return json({ error: 'Choose a photo up to 4 MB.' }, 400);
    let data = new Uint8Array(await file.arrayBuffer());
    let mime = verifiedFileType(data);
    if (!mime || mime === 'application/pdf' || file.type !== mime) return json({ error: 'Upload an actual JPG, PNG or WebP photograph.' }, 400);
    const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const listing = form.get('listing') === 'true';
    if (listing) {
      if (resource.resource_type !== 'location') return json({ error: 'Listing photos belong to a location.' }, 400);
      try {
        data = new Uint8Array(await sharp(data, { limitInputPixels: 40_000_000 })
          .rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp().toBuffer());
        mime = 'image/webp';
      } catch {
        return json({ error: 'This photo could not be read. Choose another image.' }, 400);
      }
    }
    const path = `${user.id}/${listing ? 'listing' : 'workspace'}/${resource.id}/${crypto.randomUUID()}.${extensions[mime]}`;
    const storage = privateStorage();
    const uploaded = await storage.upload(path, data, { contentType: mime, upsert: false });
    if (uploaded.error) throw uploaded.error;
    const args = { resource: resource.id, expected_version: version, photo: null, object_path: path, original_name: file.name.slice(0, 150), content_type: mime, bytes: data.byteLength };
    const result = listing
      ? await client.rpc('manage_partner_listing_photo', { ...args, action: 'upload' })
      : await client.rpc('change_partner_resource_photo', args);
    if (result.error) { await storage.remove([path]); throw result.error; }
    return json({ saved: true }, 201);
  } catch (error) { return workspaceFailure(error); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const { client, resource } = await resourceSession(request, context);
    const query = new URL(request.url).searchParams;
    const photo = query.get('photo') || '';
    const version = Number(query.get('version'));
    if (!uuid(photo) || !Number.isInteger(version) || version < 1) return json({ error: 'Invalid photo.' }, 400);
    const result = await client.rpc('manage_partner_listing_photo', {
      resource: resource.id, expected_version: version, action: 'primary', photo,
      object_path: null, original_name: null, content_type: null, bytes: null,
    });
    if (result.error) throw result.error;
    return json({ saved: true });
  } catch (error) { return workspaceFailure(error); }
}
export async function GET(request: Request, context: Context) {
  try {
    const { client, resource } = await resourceSession(request, context);
    const photo = new URL(request.url).searchParams.get('photo') || '';
    if (!uuid(photo)) return json({ error: 'Photo not found.' }, 404);
    const result = await client.from('partner_resource_photos').select('path').eq('id', photo).eq('resource_id', resource.id).maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return json({ error: 'Photo not found.' }, 404);
    const signed = await client.storage.from('partner-verification').createSignedUrl(result.data.path, 60);
    if (signed.error) throw signed.error;
    return json({ url: signed.data.signedUrl });
  } catch (error) { return workspaceFailure(error); }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const { client, resource } = await resourceSession(request, context);
    const query = new URL(request.url).searchParams;
    const photo = query.get('photo') || '';
    const version = Number(query.get('version'));
    if (!uuid(photo) || !Number.isInteger(version)) return json({ error: 'Invalid photo.' }, 400);
    const found = await client.from('partner_resource_photos').select('path,is_listing_photo').eq('id', photo).eq('resource_id', resource.id).maybeSingle();
    if (found.error) throw found.error;
    if (!found.data) return json({ error: 'Photo not found.' }, 404);
    const storage = privateStorage();
    const args = { resource: resource.id, expected_version: version, photo, object_path: null, original_name: null, content_type: null, bytes: null };
    const result = found.data.is_listing_photo
      ? await client.rpc('manage_partner_listing_photo', { ...args, action: 'remove' })
      : await client.rpc('change_partner_resource_photo', args);
    if (result.error) throw result.error;
    await storage.remove([found.data.path]);
    return json({ removed: true });
  } catch (error) { return workspaceFailure(error); }
}
