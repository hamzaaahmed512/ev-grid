import Link from 'next/link';
import { redirect } from 'next/navigation';
import MarketplaceSettings from '@/components/MarketplaceSettings';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
export default async function Page(){const user=await getServerUser();if(!user)redirect('/login');if(!(await getServerRoles(user.id)).includes('admin'))return <main>Administrator access required.</main>;return <main className="container standalone-page"><Link className="link-button" href="/admin/applications">Back to application reviews</Link><h1>Marketplace settings</h1><MarketplaceSettings/></main>;}
