/**
 * Builds the GitHub Pages site into dist-site/:
 *  - site/ (landing page, demo page shell, styles) is copied as is;
 *  - src/web/main.tsx (the web demo: editor UI + in-page host + WebMCP) is bundled to demo/app.js
 *    and demo/app.css;
 *  - the QuickJS WebAssembly (code mode) and the agent skill (dist/mcp-skill.json) are copied next to it.
 * Flags: --minify (production), --watch (rebuild the bundle on change), --out <dir>.
 * Requires dist/validators.js and dist/mcp-skill.json (npm run build creates both).
 */
import { build, context } from 'esbuild';
import { cpSync, copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const minify = args.includes('--minify');
const watch = args.includes('--watch');
const outIdx = args.indexOf('--out');
const out = resolve(root, outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : 'dist-site');

if (!existsSync(join(root, 'dist/validators.js'))) {
  execFileSync(process.execPath, [join(root, 'scripts/build-schemas.mjs')], { stdio: 'inherit', cwd: root });
}
if (!existsSync(join(root, 'dist/mcp-skill.json')) || !watch) {
  execFileSync(process.execPath, [join(root, 'scripts/run-ts.mjs'), join(root, 'scripts/gen-mcp-tools.ts')], { stdio: 'inherit', cwd: root });
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'demo'), { recursive: true });
cpSync(join(root, 'site'), out, { recursive: true });
mkdirSync(join(out, 'assets'), { recursive: true });
// The store listing icon (social previews); site/assets/logo.svg is the same mark as a vector.
copyFileSync(join(root, 'media/icon.png'), join(out, 'assets/icon.png'));
copyFileSync(join(root, 'node_modules/@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm'), join(out, 'demo/quickjs.wasm'));
copyFileSync(join(root, 'dist/mcp-skill.json'), join(out, 'demo/skill.json'));
// GitHub Pages: serve files as they are (no Jekyll processing).
writeFileSync(join(out, '.nojekyll'), '');

/** @type {import('esbuild').BuildOptions} */
const options = {
  absWorkingDir: root,
  entryPoints: ['src/web/main.tsx'],
  outfile: join(out, 'demo/app.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  jsx: 'automatic',
  sourcemap: !minify,
  minify,
  loader: { '.css': 'css', '.woff2': 'base64' },
  define: {
    'process.env.NODE_ENV': JSON.stringify(minify ? 'production' : 'development'),
    // The QuickJS emscripten loader resolves its .wasm against import.meta.url, which an IIFE bundle
    // does not have. The bytes are passed in (setQuickJsWasmLoader); this only keeps the URL valid.
    'import.meta.url': 'document.baseURI',
  },
  alias: { 'openboard-validators': './dist/validators.js' },
  logLevel: 'info',
};

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.log(`watching src/web -> ${out}`);
} else {
  await build(options);
  console.log(`built site -> ${out}`);
}
