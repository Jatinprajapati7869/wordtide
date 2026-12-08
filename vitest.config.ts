import { defineConfig } from 'vitest/config';

// Same @ alias as WXT, so tests can import content scripts that import lib modules.
export default defineConfig({
  test: { environment: 'jsdom' },
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
});
