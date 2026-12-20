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
import Script from 'next/script';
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
        <Script id="ev-grid-invite-redirect" strategy="beforeInteractive">
          {`(function(){try{var h=new URLSearchParams(location.hash.slice(1));var q=new URLSearchParams(location.search);if(location.pathname==='/accept-invite')return;if(q.get('type')==='invite'&&(q.get('token_hash')||q.get('code'))||location.pathname==='/'&&q.get('code')){location.replace('/accept-invite?'+q.toString());return}if(h.get('type')==='invite'||location.pathname==='/reset-password'&&q.get('invite')==='1'){location.replace('/accept-invite?verified=1'+(location.hash||''))}}catch(_){}})();`}
        </Script>
        <link
          rel="preload"
          href="/fonts/manrope-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <InlineFormValidation />
        <QueryProvider><AuthProvider>{children}<Suspense fallback={null}><MobileBottomNavigation /></Suspense></AuthProvider></QueryProvider>
      </body>
    </html>
  );
}
