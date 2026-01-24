import type { NextConfig } from "next";

// Security headers to protect against common vulnerabilities
const securityHeaders = [
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on'
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload'
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff'
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY'
  },
  {
    key: 'X-XSS-Protection',
    value: '1; mode=block'
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin'
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(self), geolocation=()'
  },
]

const nextConfig: NextConfig = {
  // Apply security headers to all routes
  async headers() {
    return [
      {
        // Apply to all routes
        source: '/:path*',
        headers: securityHeaders,
      },
    ]
  },

  // Disable x-powered-by header
  poweredByHeader: false,

  // Configure allowed image domains if using next/image with external sources
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        protocol: 'https',
        hostname: 'via.placeholder.com',
      },
    ],
  },

  // Use Turbopack (default in Next.js 16)
  // The @huggingface/transformers library works with Turbopack's WASM support
  turbopack: {
    // Turbopack config for WASM support
    resolveAlias: {
      // Ensure node-specific modules are not bundled for browser
      fs: { browser: './src/shared/lib/empty-module.ts' },
      path: { browser: './src/shared/lib/empty-module.ts' },
      crypto: { browser: './src/shared/lib/empty-module.ts' },
    },
  },
};

export default nextConfig;
