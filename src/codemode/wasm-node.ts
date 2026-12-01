/**
 * Node hosts (extension host, MCP server, tests): reads `quickjs.wasm` from disk and installs it as the
 * code-mode sandbox's WebAssembly loader. Importing this module installs the loader.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setQuickJsWasmLoader } from './sandbox';

const WASM_FILE = 'quickjs.wasm';

function candidateWasmPaths(): string[] {
  const out: string[] = [];
  if (process.env.OPENBOARD_QUICKJS_WASM) out.push(process.env.OPENBOARD_QUICKJS_WASM);
  // Bundled layout: dist/extension.js and dist/mcp.js sit next to dist/quickjs.wasm.
  if (typeof __dirname === 'string') out.push(path.join(__dirname, WASM_FILE));
  try {
    // Development / tests: straight from node_modules.
    const req = createRequire(path.join(process.cwd(), 'package.json'));
    out.push(req.resolve('@jitl/quickjs-wasmfile-release-sync/wasm'));
  } catch {
    /* not installed here */
  }
  return out;
}

/** The QuickJS WebAssembly bytes from the first existing candidate path. */
export function loadNodeQuickJsWasm(): ArrayBuffer {
  const tried = candidateWasmPaths();
  for (const p of tried) {
    if (!existsSync(p)) continue;
    const buf = readFileSync(p);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  throw new Error(`QuickJS WebAssembly file not found (looked for ${tried.join(', ') || WASM_FILE})`);
}

setQuickJsWasmLoader(loadNodeQuickJsWasm);
