import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['mathlive', '@cortex-js/compute-engine'],
  // The dev badge's default corner, bottom left, is where the account pill sits.
  devIndicators: { position: 'bottom-right' },
  turbopack: {
    root: __dirname,
  },
  // Where Supabase sends a Google sign-in it can't tie to an attempt, such as one
  // left open too long: the home page, which would say nothing of it.
  async redirects() {
    return [
      {
        source: '/',
        has: [{ type: 'query', key: 'error_code' }],
        destination: '/sign-in?auth_error=failed',
        permanent: false,
      },
    ];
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
