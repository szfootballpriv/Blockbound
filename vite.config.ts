import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    // Not "assets": what was missing there for a moment, browsers were told to remember as missing for a year.
    assetsDir: 'files',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
  worker: {
    format: 'es',
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/net/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['tests/net/setup.ts'],
  },
});
