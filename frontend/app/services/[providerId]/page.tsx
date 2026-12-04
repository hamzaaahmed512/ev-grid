import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ProviderProfileView } from '@/components/services/ProviderProfileView';

export const metadata: Metadata = {
  title: 'EV Specialist Profile — EV Grid',
  description: 'Inspect EV technician credentials, workshop services, pricing, and coverage areas.',
};

export default async function ProviderProfilePage({
  params,
}: {
  params: Promise<{ providerId: string }>;
}) {
  const { providerId } = await params;
  const numericId = Number(providerId);

  if (!Number.isInteger(numericId) || numericId <= 0) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-state-card">
            <h3>Invalid EV specialist link</h3>
            <p>The requested EV service provider identifier is not valid.</p>
            <Link href="/services" className="mp-btn-primary">
              Browse EV Services
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="mp-page">
          <div className="mp-wrap">
            <div className="mp-skeleton-box" style={{ height: 220 }} />
          </div>
        </div>
      }
    >
      <ProviderProfileView providerId={numericId} />
    </Suspense>
  );
}
