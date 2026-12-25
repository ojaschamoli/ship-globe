import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths: the page is served from a folder we do not choose.
  base: './',
  worker: { format: 'es' },
  // saver.html is the page without a screen that the app opens to save the forecast.
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500, rolldownOptions: { input: ['index.html', 'saver.html'] } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
