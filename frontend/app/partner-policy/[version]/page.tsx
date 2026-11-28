import { notFound } from 'next/navigation';
import PartnerPolicyPage from '@/components/PartnerPolicyPage';
import { partnerPolicies } from '@/lib/partner-policy';
export const metadata = { title: 'Partner Policy | EV Grid' };
export function generateStaticParams() { return Object.keys(partnerPolicies).map(version => ({ version })); }
export default async function Page({ params }: { params: Promise<{ version: string }> }) {
  const { version } = await params;
  if (!Object.hasOwn(partnerPolicies, version)) notFound();
  return <PartnerPolicyPage version={version} />;
}
