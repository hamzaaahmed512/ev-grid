import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import NotificationCenter from '@/components/NotificationCenter';
export default async function Page(){const client=await createClient();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/login');return <NotificationCenter/>;}
