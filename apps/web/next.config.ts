import path from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image.
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  transpilePackages: ['@patudos/shared'],
  // Photos are plain <img> tags: the API already serves resized, EXIF-free WebP variants, and
  // optimising them would mean allow-listing every S3_PUBLIC_ENDPOINT host (MinIO locally).
  images: { unoptimized: true },
  // `next dev` would otherwise write AGENTS.md/CLAUDE.md into apps/web whenever it detects an
  // AI coding agent; the repository's own CLAUDE.md (root) is the single source of instructions.
  agentRules: false,
};

// Sentry (src/instrumentation*.ts) only reports when a DSN is set. Source maps are uploaded only
// when SENTRY_AUTH_TOKEN (+ SENTRY_ORG, SENTRY_PROJECT) exist at build time; otherwise the build
// is untouched by Sentry's upload step.
const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !uploadSourceMaps },
});
