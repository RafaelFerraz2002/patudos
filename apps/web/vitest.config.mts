import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Node by default; DOM tests opt in with a `// @vitest-environment jsdom` comment.
export default defineConfig({
  resolve: { alias: { '@': path.join(import.meta.dirname, 'src') } },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
