import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import CollaboratorRegistration from '@/components/CollaboratorRegistration';

export const metadata = { title: 'Collaborator registration | EV Grid' };
export default async function Page({ searchParams }: { searchParams: Promise<{ kind?: string; auth_error?: string }> }) {
  const params = await searchParams;
  const kind = params.kind === 'station' ? 'station' : 'host';
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (user?.email_confirmed_at) redirect(`/register/${kind}`);
  return <CollaboratorRegistration kind={kind} initialError={params.auth_error?.slice(0, 500)}/>;
}
