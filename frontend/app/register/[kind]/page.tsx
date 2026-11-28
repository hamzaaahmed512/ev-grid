import {createClient} from '@/lib/supabase/server';
import {redirect,notFound} from 'next/navigation';
import PartnerOnboarding from '@/components/PartnerOnboarding';
export const metadata={title:'Partner application | EV Grid'};
export default async function Page({params}:{params:Promise<{kind:string}>}) {
  const {kind}=await params;if(kind!=='host'&&kind!=='station')notFound();
  const client=await createClient();const {data:{user}}=await client.auth.getUser();
  if(!user?.email_confirmed_at)redirect(`/collaborator/register?kind=${kind}`);
  return <PartnerOnboarding kind={kind} email={user.email||''} name={String(user.user_metadata.full_name||user.user_metadata.name||'')}/>;
}
