import { createClient as createAdminClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { readRoles } from '@/lib/roles';

const noStore = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403, headers: noStore });
  }

  const client = await createClient();
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Please sign in again.' }, { status: 401, headers: noStore });
  }

  const roles = await readRoles(client, user.id).catch(() => null);
  if (!roles || roles.length !== 1 || roles[0] !== 'driver') {
    return NextResponse.json({ error: 'This action is available to driver accounts.' }, { status: 403, headers: noStore });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'Account deletion is temporarily unavailable.' }, { status: 503, headers: noStore });
  }

  const admin = createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: person, error: lookupError } = await admin.from('users')
    .select('id, email, account_status').eq('supabase_uid', user.id).maybeSingle();
  if (lookupError || !person || person.account_status !== 'active') {
    return NextResponse.json({ error: 'Your account record could not be verified.' }, { status: 409, headers: noStore });
  }

  const { data: marked, error: markError } = await admin.from('users')
    .update({ account_status: 'deleted', deleted_at: new Date().toISOString(), email: `deleted-${user.id}@deleted.evgrid.invalid` })
    .eq('id', person.id).eq('supabase_uid', user.id).eq('account_status', 'active').select('id').maybeSingle();
  if (markError || !marked) {
    return NextResponse.json({ error: 'Your account could not be deleted. Please try again.' }, { status: 503, headers: noStore });
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, true);
  if (deleteError) {
    await admin.from('users').update({ account_status: 'active', deleted_at: null, email: person.email })
      .eq('id', person.id).eq('supabase_uid', user.id).eq('account_status', 'deleted');
    return NextResponse.json({ error: 'Your account could not be deleted. Please try again.' }, { status: 503, headers: noStore });
  }

  return NextResponse.json({ ok: true }, { headers: noStore });
}
