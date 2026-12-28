import path from 'path';
import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts, so that tests do not start the Electron plugins.
export default defineConfig({
  resolve: { alias: { '@shared': path.resolve(__dirname, 'shared') } },
  test: { environment: 'node', include: ['test/unit/**/*.test.ts'] },
});
