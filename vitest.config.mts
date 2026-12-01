import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';

/** Loads `.woff2` imports as base64 strings, like the esbuild `base64` loader the bundles use. */
const woff2Base64: Plugin = {
  name: 'woff2-base64',
  enforce: 'pre',
  load(id) {
    const file = id.split('?')[0]!;
    if (!file.endsWith('.woff2')) return null;
    return `export default ${JSON.stringify(readFileSync(file).toString('base64'))};`;
  },
};

// Component tests (`*.dom.test.tsx`) opt into a DOM per file with `// @vitest-environment jsdom`.
export default defineConfig({
  plugins: [woff2Base64],
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts', 'src/**/*.dom.test.tsx'],
    environment: 'node',
    // Builds dist/validators.js once before the run (the host tests load it like the extension does).
    globalSetup: ['test/helpers/global-setup.ts'],
    // Node hosts install the QuickJS wasm loader; tests run as one.
    setupFiles: ['test/helpers/fast-check-setup.ts', 'src/codemode/wasm-node.ts'],
    // More workers than this crashed intermittently on Windows (out of memory in the worker pool).
    maxWorkers: 4,
  },
});
