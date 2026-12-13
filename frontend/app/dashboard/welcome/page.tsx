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
  if (!roles.includes('driver')) redirect('/dashboard/driver');
  const { next } = await searchParams;
  return <WelcomeSetup next={safeNext(next)} />;
}
