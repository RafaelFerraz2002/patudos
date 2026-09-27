// https://docs.expo.dev/guides/using-eslint/
/* global __dirname */
const path = require('node:path');
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-config-prettier');

module.exports = defineConfig([
  expoConfig,
  prettier,
  {
    // Absolute tsconfig so the `@/` alias also resolves when ESLint runs from the repo root
    // (lint-staged in the pre-commit hook), not only from apps/mobile.
    settings: {
      'import/resolver': {
        typescript: { project: path.join(__dirname, 'tsconfig.json') },
        node: true,
      },
    },
  },
  { ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*', 'expo-env.d.ts'] },
]);
