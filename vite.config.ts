import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths: the page is served from a folder we do not choose.
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
