import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * Content-Security-Policy (D-031). Everything is same-origin: the API is proxied under /api/v1.
 * Scripts allow 'unsafe-inline' because Next.js injects inline bootstrap scripts into statically
 * rendered pages (nonces would force every page to render dynamically). External scripts,
 * connections, frames, objects and form targets are all blocked. Dev adds 'unsafe-eval' for React.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
];

const config: NextConfig = {
  // Docker builds set NEXT_OUTPUT=standalone (self-contained server); local `next start` is unaffected.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const, outputFileTracingRoot: path.resolve(process.cwd(), '../..') } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@vocab/shared'],
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The service worker must always be revalidated so updates roll out promptly.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }] },
    ];
  },
};

export default config;
