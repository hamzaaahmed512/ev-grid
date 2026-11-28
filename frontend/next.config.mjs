import path from 'node:path';
import {fileURLToPath} from 'node:url';
const projectRoot=path.dirname(fileURLToPath(import.meta.url));
export default {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  outputFileTracingRoot:projectRoot,
  async headers() {
    return [{
      source: '/:path*',
      headers: [{
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin-allow-popups',
      }],
    }];
  },
};
