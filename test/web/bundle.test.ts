/**
 * The web demo bundles for the browser: nothing it imports needs Node (esbuild with `platform:
 * 'browser'` fails on any Node built-in), and the core no longer reaches for `Buffer` or `node:zlib`.
 */
import { build } from 'esbuild';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');

describe('web demo bundle', () => {
  it('builds for the browser without Node built-ins', async () => {
    const r = await build({
      absWorkingDir: root,
      entryPoints: ['src/web/main.tsx'],
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'iife',
      target: 'es2022',
      jsx: 'automatic',
      minify: true,
      outdir: 'out-web-test',
      loader: { '.css': 'css', '.woff2': 'base64' },
      define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': 'document.baseURI' },
      alias: { 'openboard-validators': './dist/validators.js' },
      logLevel: 'silent',
      metafile: true,
    });
    expect(r.errors).toEqual([]);
    const inputs = Object.keys(r.metafile!.inputs);
    expect(inputs.some((p) => p.includes('src/host/extension') || p.includes('src/mcp/'))).toBe(false);
    expect(inputs.some((p) => p.includes('wasm-node') || p.includes('node-font-decoders'))).toBe(false);
    const js = r.outputFiles.find((f) => f.path.endsWith('.js'))!.text;
    expect(js).not.toMatch(/require\(["']node:/);
    expect(js).not.toMatch(/\bBuffer\.from\(/);
  }, 120_000);
});
