import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  outputFileTracingRoot: projectRoot,

  // Performance
  compress: true,
  poweredByHeader: false,

  // Image optimization
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 86400,
  },

  // Tree-shaking for large icon/chart libraries
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
    // Keep pages already visited in the browser's router cache, so moving back
    // and forth in the portal doesn't wait on the server each time.
    staleTimes: { dynamic: 30, static: 180 },
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
        ],
      },
      {
        // Static files in public/ have fixed names, so cache them for a week and refresh quietly in the background.
        source: '/:path((?:fonts|avatars)/.*|.*\\.(?:webp|png|jpg|jpeg|svg|mp4|woff2))',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }],
      },
      {
        // Android app download: correct file type so phones offer to install it, and a friendly file name.
        source: '/downloads/:file*.apk',
        headers: [
          { key: 'Content-Type', value: 'application/vnd.android.package-archive' },
          { key: 'Content-Disposition', value: 'attachment; filename="EV-Grid.apk"' },
          { key: 'Cache-Control', value: 'public, max-age=300, must-revalidate' },
        ],
      },
    ];
  },
};

export default nextConfig;
