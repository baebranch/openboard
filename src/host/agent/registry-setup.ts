/** Composition helper: builds the registry with all tool modules (no vscode import). */
import { registerArrangeTools } from '../../core/tools/arrange-tools';
import { registerBatchTool } from '../../core/tools/batch-tool';
import { registerConnectTools } from '../../core/tools/connect-tools';
import { registerBoardTools, type BoardLifecycleHost } from '../../core/tools/board-tools';
import { StubBoardLifecycleHost } from './lifecycle-host';
import { registerCoreExtraTools } from '../../core/tools/core-extra-tools';
import type { SelectionStore } from '../../core/tools/view-tools';
import { registerElementTools } from '../../core/tools/element-tools';
import { registerExportTools, type ExportHost } from '../../core/tools/export-tools';
import { registerImportTools } from '../../core/tools/import-tools';
import { registerLayoutTools } from '../../core/tools/layout-tools';
import { registerTokenTools } from '../../core/tools/token-tools';
import { registerComponentTools } from '../../core/tools/component-tools';
import { registerIconTools } from '../../core/tools/icon-tools';
import { registerFontTools } from '../../core/tools/font-tools';
import { registerLintTools } from '../../core/tools/lint-tools';
import { registerStyleTools } from '../../core/tools/style-tools';
import { registerUiTools } from '../../core/tools/ui-tools';
import type { FontDecoders } from '../../core/text/font-file';
import { DefaultToolRegistry, type ToolRegistryOptions } from '../../core/tools/registry';
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import { HostBoardResolver, type BoardHost } from '../../core/tools/resolution';

export interface CreateRegistryOptions {
  boardHost: BoardHost;
  exportHost: ExportHost;
  validators?: ToolRegistryOptions['validators'];
  /** Board lifecycle host; defaults to a stub until wired in activation (16.12). */
  lifecycleHost?: BoardLifecycleHost;
  /** Per-window selection store; defaults to an in-memory store. */
  selection?: SelectionStore;
  /** Installed font families once known (for missing-font warnings); undefined while unknown. */
  installedFonts?: () => readonly string[] | undefined;
}

/** WOFF (zlib) and WOFF2 (brotli) decompression for font registration, with an output size cap. */
const MAX_FONT_DECODED_BYTES = 64 * 1024 * 1024;
export const nodeFontDecoders: FontDecoders = {
  inflate: (b) => new Uint8Array(inflateSync(b, { maxOutputLength: MAX_FONT_DECODED_BYTES })),
  brotli: (b) => new Uint8Array(brotliDecompressSync(b, { maxOutputLength: MAX_FONT_DECODED_BYTES })),
};

export function createRegistry(options: CreateRegistryOptions): DefaultToolRegistry {
  const registry = new DefaultToolRegistry({
    validators: options.validators,
    resolver: new HostBoardResolver(options.boardHost),
  });
  registerElementTools(registry, options.installedFonts ? { installedFonts: options.installedFonts } : {});
  registerFontTools(registry, { decoders: nodeFontDecoders });
  registerLintTools(registry, options.installedFonts ? { installedFonts: options.installedFonts } : {});
  registerStyleTools(registry);
  registerUiTools(registry);
  registerArrangeTools(registry);
  registerConnectTools(registry);
  registerLayoutTools(registry);
  registerTokenTools(registry);
  registerComponentTools(registry);
  registerIconTools(registry);
  registerImportTools(registry);
  registerExportTools(registry, options.exportHost);
  registerBoardTools(registry, options.lifecycleHost ?? new StubBoardLifecycleHost());
  registerCoreExtraTools(registry, { selection: options.selection });
  registerBatchTool(registry);
  return registry;
}
