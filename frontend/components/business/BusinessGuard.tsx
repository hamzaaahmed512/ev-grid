"use client";
import {useEffect,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {useAuth} from '@/lib/auth-context';
import {dashboardDestination} from '@/lib/navigation';
import {EmptyState,LoadingState} from '@/components/Interface';
export default function BusinessGuard({children}:{children:ReactNode}){
 const auth=useAuth(),router=useRouter();
 useEffect(()=>{if(!auth.loading&&!auth.rolesLoading&&!auth.user)router.replace('/login');},[auth.loading,auth.rolesLoading,auth.user?.id,router]);
 if(auth.loading||auth.rolesLoading)return <LoadingState label="Verifying station portal access…"/>;
 if(!auth.user)return <EmptyState title="Sign in to continue" description="Use your station account to open this workspace." action={<Link className="btn btn-primary" href="/login">Sign in</Link>}/>;
 if(!auth.roles.includes('station_operator'))return <EmptyState title="Station account required" description="This workspace is available to approved station operators." action={<Link className="btn btn-primary" href={dashboardDestination(auth.roles)||'/application-status'}>Open my portal</Link>}/>;
 return children;
}
