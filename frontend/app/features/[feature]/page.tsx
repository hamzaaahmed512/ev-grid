import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import DevelopmentPhase from '@/components/DevelopmentPhase';
import { isUpcomingFeature, upcomingFeatures } from '@/lib/upcoming-features';

type Props = { params: Promise<{ feature: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(upcomingFeatures).map(feature => ({feature}));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { feature } = await params;
  if (!isUpcomingFeature(feature)) notFound();
  return { title: upcomingFeatures[feature] + ' — In Development | EV Grid' };
}

export default async function FeaturePage({ params }: Props) {
  const { feature } = await params;
  if (!isUpcomingFeature(feature)) notFound();
  const name = upcomingFeatures[feature];
  return <DevelopmentPhase title={name + ' — In Development'} feature={name}/>;
}
