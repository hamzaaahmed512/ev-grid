import App from '@/components/App';
import { redirect } from 'next/navigation';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const application = /^\/register\/(host|station)$/.exec(next || '');
  if (application) redirect(`/collaborator/register?kind=${application[1]}`);
  return <App initialAuth />;
}
