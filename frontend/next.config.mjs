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
    formats: ['image/webp', 'image/avif'],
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
    ];
  },
};

export default nextConfig;
