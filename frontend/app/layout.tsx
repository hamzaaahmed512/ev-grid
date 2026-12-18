import type { Metadata, Viewport } from 'next';
import './globals.css';
import './responsive.css';
import './polish.css';
import './partner.css';
import './admin-review.css';
import './workspace.css';
import './platform.css';
import './public-header.css';
import './partner-policy.css';
import './experience.css';
import './marketplace.css';
import './gridserve-layout.css';
import './data-tables.css';
import './premium-landing.css';
import './portals.css';
import './artwork.css';
import './account-delete.css';
import './sign-in.css';
import { AuthProvider } from '../lib/auth-context';
import { QueryProvider } from '../lib/query-provider';
import { Suspense } from 'react';
import MobileBottomNavigation from '@/components/MobileBottomNavigation';
import InlineFormValidation from '@/components/InlineFormValidation';
import { defaultDescription, marketingMetadata } from '@/lib/marketing-metadata';
import { siteUrl } from '@/lib/public-site';

export const metadata: Metadata = {
  ...marketingMetadata('EV Grid | Find EV chargers in Pakistan', defaultDescription),
  metadataBase: new URL(siteUrl),
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [{ url: '/favicon-teal.png?v=3', type: 'image/png', sizes: '64x64' }],
    shortcut: ['/favicon-teal.png?v=3'],
    apple: ['/favicon-teal.png?v=3'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link
          rel="preload"
          href="/fonts/manrope-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link rel="preload" href="/fonts/montserrat-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <InlineFormValidation />
        <QueryProvider><AuthProvider>{children}<Suspense fallback={null}><MobileBottomNavigation /></Suspense></AuthProvider></QueryProvider>
      </body>
    </html>
  );
}
