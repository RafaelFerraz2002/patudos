import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Only pure lib code and route handlers are unit-tested, so the node environment is enough.
export default defineConfig({
  resolve: { alias: { '@': path.join(import.meta.dirname, 'src') } },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
