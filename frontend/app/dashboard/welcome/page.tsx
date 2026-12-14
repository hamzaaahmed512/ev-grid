import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import WelcomeSetup from './WelcomeSetup';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
import { safeNext } from '@/lib/driver-setup';
import type { AccountRole } from '@/lib/roles';

export const metadata: Metadata = { title: 'Set up your profile | EV Grid', robots: { index: false } };

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await getServerUser();
  if (!user) redirect('/login');
  const roles = await getServerRoles(user.id).catch((): AccountRole[] => []);
  const partner = roles.includes('host') || roles.includes('station_operator');
  if (!roles.includes('driver') && !partner) redirect('/dashboard/driver');
  const { next } = await searchParams;
  const audience = !roles.includes('driver') || next?.startsWith('/dashboard/host') || next?.startsWith('/dashboard/station') ? 'partner' : 'driver';
  const fallback = audience === 'partner' ? (roles.includes('host') ? '/dashboard/host' : '/dashboard/station') : '/dashboard/driver';
  return <WelcomeSetup next={safeNext(next, fallback)} audience={audience} />;
}
