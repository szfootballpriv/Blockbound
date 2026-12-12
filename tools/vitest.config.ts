import { defineConfig } from 'vitest/config';

/** Analysis scripts (not part of the test suite): npx vitest run -c tools/vitest.config.ts */
export default defineConfig({
  test: { include: ['tools/**/*.tool.ts'], testTimeout: 600_000, reporters: ['dot'] },
});
