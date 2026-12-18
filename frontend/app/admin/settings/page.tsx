import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageHeading } from '@/components/Interface';
import CommissionSettings from '@/components/CommissionSettings';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
export default async function Page(){const user=await getServerUser();if(!user)redirect('/login');if(!(await getServerRoles(user.id)).includes('admin'))return <main>Administrator access required.</main>;return <section><PageHeading title="Commission settings" action={<Link className="btn btn-outline" href="/admin/applications">Partner applications</Link>}/><CommissionSettings/></section>;}
