import path from 'node:path';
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

export default nextConfig;
