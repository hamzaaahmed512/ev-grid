import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { readRoles } from '@/lib/roles';
import MarketplaceSettings from '@/components/MarketplaceSettings';
export default async function Page(){const client=await createClient();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/login');if(!(await readRoles(client,user.id)).includes('admin'))return <main>Administrator access required.</main>;return <main className="container standalone-page"><Link className="link-button" href="/admin/applications">Back to application reviews</Link><h1>Marketplace settings</h1><MarketplaceSettings/></main>;}
