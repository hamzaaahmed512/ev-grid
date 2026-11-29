import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { readRoles } from '@/lib/roles';
import ReviewModeration from '@/components/ReviewModeration';
export default async function Page(){const client=await createClient();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/login');if(!(await readRoles(client,user.id)).includes('admin'))return <main>Administrator access required.</main>;return <ReviewModeration/>;}
