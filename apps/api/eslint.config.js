import node from '@patudos/config/eslint/node';

export default [
  ...node,
  {
    files: ['**/*.ts'],
    languageOptions: {
      // Tells consistent-type-imports that decorated constructor params need real (value) imports for Nest DI.
      parserOptions: {
        emitDecoratorMetadata: true,
        experimentalDecorators: true,
      },
    },
    rules: {
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
];
