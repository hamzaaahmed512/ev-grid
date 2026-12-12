import type { Metadata } from 'next';

export const defaultDescription = 'Find and reserve EV charging at private hosts and commercial stations across Pakistan.';
const shareImage = { url: '/ev-grid-hero-daylight.jpg', width: 1376, height: 768, alt: 'An electric vehicle at an EV Grid charging station' };

export function marketingMetadata(title: string, description: string, canonical?: string): Metadata {
  return {
    title,
    description,
    ...(canonical && { alternates: { canonical } }),
    openGraph: { type: 'website', siteName: 'EV Grid', title, description, url: canonical, images: [shareImage] },
    twitter: { card: 'summary_large_image', title, description, images: [shareImage] },
  };
}
