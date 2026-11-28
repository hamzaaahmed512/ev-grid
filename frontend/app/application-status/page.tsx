import {createClient} from '@/lib/supabase/server';
import {redirect} from 'next/navigation';
import PartnerStatus from '@/components/PartnerStatus';
export const metadata={title:'Application status | EV Grid'};
export default async function Page(){const client=await createClient();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/login?next=%2Fapplication-status');return <PartnerStatus createdAt={user.created_at} supportEmail={process.env.PARTNER_SUPPORT_EMAIL||null}/>;}
