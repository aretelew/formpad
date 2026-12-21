import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['mathlive', '@cortex-js/compute-engine'],
  // The dev badge's default corner, bottom left, is where the account pill sits.
  devIndicators: { position: 'bottom-right' },
  turbopack: {
    root: __dirname,
  },
  // Each build of Giac has its own folder (scripts/build-giac.sh), so its files never change.
  async headers() {
    return [
      {
        source: '/giac/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;
