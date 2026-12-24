import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';
import { blogVitePlugin } from './.vitepress/blog/vite-plugin.ts';

export default defineConfig({
  base: '/',
  plugins: [blogVitePlugin()],
  server: {
    port: process.env.PORT ? Number.parseInt(process.env.PORT) : 5173,
    strictPort: false,
  },
  publicDir: resolve(import.meta.dirname, 'public'),
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: resolve(import.meta.dirname, 'index.html'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    include: ['src/**/__tests__/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/__tests__/**'],
      reporter: ['text', 'json-summary', 'lcov'],
      reportsDirectory: 'coverage',
      thresholds: {
        // Negative thresholds cap absolute uncovered items, so growth cannot
        // dilute the gate by keeping the same percentage.
        statements: -2035,
        branches: -2037,
        functions: -279,
        lines: -1601,
      },
    },
  },
});
