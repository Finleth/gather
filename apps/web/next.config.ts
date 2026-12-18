import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function nextConfig(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return {};
  const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:3001';
  return {
    distDir: '.next-dev',
    // The floating development badge covers Overview in the mobile navigation.
    devIndicators: false,
    async rewrites() {
      return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
    },
  };
}
