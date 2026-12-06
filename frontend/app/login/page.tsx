import App from '@/components/App';
import { isEvGridAndroidApp } from '@/lib/android-app';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const application = /^\/register\/(host|station)$/.exec(next || '');
  if (application) redirect(`/collaborator/register?kind=${application[1]}`);
  return <App initialAuth appLogin={isEvGridAndroidApp((await headers()).get('user-agent'))} />;
}
