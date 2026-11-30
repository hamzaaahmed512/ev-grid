import { redirect } from 'next/navigation';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
import ReviewModeration from '@/components/ReviewModeration';
export default async function Page(){const user=await getServerUser();if(!user)redirect('/login');if(!(await getServerRoles(user.id)).includes('admin'))return <main>Administrator access required.</main>;return <ReviewModeration/>;}
