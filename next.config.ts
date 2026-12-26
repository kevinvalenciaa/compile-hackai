import type { NextConfig } from "next";
import { isSupabaseConfigured } from "./src/config/supabase";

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

// Headers required for FFmpeg.wasm to use SharedArrayBuffer
// Using 'credentialless' allows loading cross-origin resources without requiring CORP headers
const ffmpegHeaders = [
  {
    key: 'Cross-Origin-Embedder-Policy',
    value: 'credentialless'
  },
  {
    key: 'Cross-Origin-Opener-Policy',
    value: 'same-origin'
  },
]

const LANDING_EXTENSION = 'landing.tsx'

// Only *.landing.tsx files are built, so new pages and API routes stay out by default.
const landingPageOnly: NextConfig = {
  pageExtensions: [LANDING_EXTENSION],
  async redirects() {
    const appPages = ['/dashboard/:path*', '/editor/:path*', '/login', '/signup']
    return appPages.map((source) => ({ source, destination: '/', permanent: false }))
  },
}

const fullApp: NextConfig = {
  pageExtensions: [LANDING_EXTENSION, 'tsx', 'ts', 'jsx', 'js'],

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
}

const nextConfig: NextConfig = {
  ...(isSupabaseConfigured ? fullApp : landingPageOnly),

  // Output standalone for Docker deployment
  output: 'standalone',

  // Allow large file uploads for video conversion (500MB)
  serverExternalPackages: ['child_process'],
  
  experimental: {
    // Increase middleware body size limit for video uploads (default is 10MB)
    middlewareClientMaxBodySize: '500mb',
    serverActions: {
      bodySizeLimit: '500mb',
    },
  },
  // Apply security headers to all routes
  async headers() {
    return [
      {
        // Apply to all routes
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        // Apply COOP/COEP headers for FFmpeg.wasm SharedArrayBuffer support
        // Only on editor pages where transcoding happens
        source: '/editor/:path*',
        headers: ffmpegHeaders,
      },
    ]
  },

  // Disable x-powered-by header
  poweredByHeader: false,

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
