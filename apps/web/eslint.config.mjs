import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  // Absolute, so the pages-dir check also works when ESLint runs from the repo root (lint-staged).
  { settings: { next: { rootDir: import.meta.dirname } } },
  // OG images render <img> through ImageResponse, not in a page. The rule exempts them itself,
  // but only when ESLint runs from apps/web (its path check is relative to the cwd), so
  // lint-staged from the repo root flagged them while `pnpm lint` called the directive unused.
  { files: ['src/app/**/opengraph-image.tsx'], rules: { '@next/next/no-img-element': 'off' } },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'playwright-report/**',
    'test-results/**',
    'blob-report/**',
  ]),
]);
