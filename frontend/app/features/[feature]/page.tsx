import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import DevelopmentPhase from '@/components/DevelopmentPhase';
import FeatureSignup from '@/components/FeatureSignup';
import { isUpcomingFeature, upcomingFeatures } from '@/lib/upcoming-features';

type Props = { params: Promise<{ feature: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(upcomingFeatures).map(feature => ({feature}));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { feature } = await params;
  if (!isUpcomingFeature(feature)) notFound();
  const name = upcomingFeatures[feature];
  return {
    title: `${name} — Coming Soon | EV Grid`,
    description: `Sign up for an email when ${name.toLowerCase()} becomes available.`,
  };
}

export default async function FeaturePage({ params }: Props) {
  const { feature } = await params;
  if (!isUpcomingFeature(feature)) notFound();
  const name = upcomingFeatures[feature];
  return <DevelopmentPhase
    title={name}
    heading={feature === 'membership' ? 'Memberships are coming soon' : `${name} coming soon`}
    description="Get notified by email when it becomes available."
    signup={<FeatureSignup key={feature} feature={feature}/>}
  />;
}
