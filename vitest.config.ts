// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Same @ alias as WXT, so tests can import content scripts that import lib modules.
export default defineConfig({
  // .agents/** holds agent skill support files, including their own test
  // suites that only run inside the skill repos they come from.
  test: {
    environment: 'jsdom',
    // The word card reads tokens.css as text, so Vitest must not blank it.
    css: true,
    // `npm run test:coverage` reports `src/lib/` coverage via @vitest/coverage-v8.
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts'],
      reporter: ['text'],
    },
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/cypress/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build,eslint,prettier}.config.*',
      '.agents/**',
    ],
  },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
