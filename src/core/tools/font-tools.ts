/**
 * `openboard.font.register | list | remove`: project fonts stored in the board. A registered font is a
 * font-file Asset plus an entry in `BoardDocument.fonts` with the metrics read from the file, so the
 * family renders on the canvas, in every export (embedded) and on every machine, and text measures with
 * its real advance widths. Each call is one transaction (one undo step).
 */
import { base64Decode, sha256Hex } from '../format';
import type { RegisteredFont } from '../model/types';
import { s } from '../schema/builder';
import { readFontFile, type FontDecoders } from '../text/font-file';
import { BUNDLED_FONT_FAMILIES, BUNDLED_FONT_WEIGHTS, GENERIC_FONT_FAMILIES } from '../text/fonts';
import type { Tx } from '../ops/model';
import type { DefaultToolRegistry, ToolDefinition } from './registry';
import { ToolFailure } from './tool-failure';

/** At most this many registered faces per board (matches the board schema). */
export const MAX_REGISTERED_FONTS = 200;

const boardProp = () => s.opt(s.string({ minLength: 1 }));
const styleSchema = () => s.enum(['normal', 'italic']);
const weightSchema = () => s.integer({ min: 100, max: 900, multipleOf: 100 });

function requireTx(tx: Tx | undefined): Tx {
  if (!tx) throw new ToolFailure('no_board', 'No board is available for this tool');
  return tx;
}

const sameFace = (a: Pick<RegisteredFont, 'family' | 'weight' | 'style'>, b: Pick<RegisteredFont, 'family' | 'weight' | 'style'>): boolean =>
  a.family.toLowerCase() === b.family.toLowerCase() && a.weight === b.weight && a.style === b.style;

interface RegisterInput {
  board?: string;
  data: string;
  family?: string;
  weight?: number;
  style?: 'normal' | 'italic';
}

interface RegisterOutput {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  assetId: string;
  format: string;
  /** `real` when advance widths were read from the file; `approximate` otherwise. */
  metrics: 'real' | 'approximate';
  replaced: boolean;
  warnings: string[];
}

function registerTool(decoders: FontDecoders): ToolDefinition<RegisterInput, RegisterOutput> {
  return {
    name: 'openboard.font.register',
    description:
      'Register a font file with the board so its family renders everywhere (canvas, exports, other machines) and text measures with its real metrics. `data` is the base64 file: TrueType (.ttf), OpenType (.otf), WOFF or WOFF2, at most 10 MB. Family, weight and style are read from the file; pass `family`, `weight` (100 to 900, step 100) or `style` (normal | italic) to override. Registering the same family, weight and style again replaces that face. Then set `fontFamily` to the family. Bundled families (Inter, Roboto, Open Sans, Poppins) need no registration.',
    inputSchema: s.object({
      board: boardProp(),
      data: s.string({ minLength: 4 }),
      family: s.opt(s.string({ minLength: 1, maxLength: 200 })),
      weight: s.opt(weightSchema()),
      style: s.opt(styleSchema()),
    }),
    outputSchema: s.object({
      family: s.string(),
      weight: s.integer(),
      style: styleSchema(),
      assetId: s.string(),
      format: s.string(),
      metrics: s.enum(['real', 'approximate']),
      replaced: s.boolean(),
      warnings: s.array(s.string()),
    }),
    boardResolution: 'required-or-active',
    handler(ctx, input) {
      const tx = requireTx(ctx.tx);
      const bytes = base64Decode(input.data);
      if (!bytes) throw new ToolFailure('invalid_input', '`data` must be base64');
      const info = readFontFile(bytes, decoders);
      if (!info.ok) throw new ToolFailure('invalid_font', `The font was not registered: ${info.error}`);
      const family = (input.family ?? info.value.family).trim();
      if (family === '' || family.length > 200) throw new ToolFailure('invalid_input', '`family` must be 1 to 200 characters');
      if (GENERIC_FONT_FAMILIES.includes(family.toLowerCase())) {
        throw new ToolFailure('invalid_input', `"${family}" is a generic CSS family and cannot be registered`);
      }
      const face = { family, weight: input.weight ?? info.value.weight, style: input.style ?? info.value.style };
      const current = tx.doc.fonts ?? [];
      const replaced = current.some((f) => sameFace(f, face));
      if (!replaced && current.length >= MAX_REGISTERED_FONTS) {
        throw new ToolFailure('limit', `A board can register at most ${MAX_REGISTERED_FONTS} font faces`);
      }
      const assetId = tx.addAsset({ mime: info.value.mime, hash: sha256Hex(bytes), width: 0, height: 0, data: input.data.replace(/\s/g, '') });
      const entry: RegisteredFont = { ...face, assetId, ...(info.value.metrics ? { metrics: { ...info.value.metrics, widths: [...info.value.metrics.widths] } } : {}) };
      const kept = [...current.filter((f) => !sameFace(f, face)), entry];
      tx.setFonts(kept);
      // A replaced face's old file goes too when no other face uses it.
      for (const old of current.filter((f) => sameFace(f, face) && f.assetId !== assetId)) {
        if (!kept.some((f) => f.assetId === old.assetId) && tx.doc.assets.some((a) => a.id === old.assetId)) tx.removeAsset(old.assetId);
      }
      const warnings: string[] = [];
      if (!info.value.metrics) warnings.push('the file has no readable advance widths, so text in this font is measured with approximate metrics');
      if (BUNDLED_FONT_FAMILIES.some((b) => b.toLowerCase() === family.toLowerCase())) {
        warnings.push(`"${family}" is also bundled; the registered file is used for this board`);
      }
      return { ...face, assetId, format: info.value.mime, metrics: info.value.metrics ? 'real' : 'approximate', replaced, warnings };
    },
  };
}

interface ListOutput {
  bundled: { family: string; weights: number[] }[];
  registered: { family: string; weight: number; style: 'normal' | 'italic'; assetId: string; metrics: 'real' | 'approximate' }[];
  generic: string[];
}

const listTool: ToolDefinition<{ board?: string }, ListOutput> = {
  name: 'openboard.font.list',
  description:
    'List the font families that render everywhere: the bundled families (Inter, Roboto, Open Sans, Poppins at weights 400 to 700), the fonts registered with this board, and the CSS generic families. Any other family renders only where it is installed, falls back to sans-serif elsewhere, and is measured with approximate metrics.',
  inputSchema: s.object({ board: boardProp() }),
  outputSchema: s.object({
    bundled: s.array(s.object({ family: s.string(), weights: s.array(s.integer()) })),
    registered: s.array(
      s.object({ family: s.string(), weight: s.integer(), style: styleSchema(), assetId: s.string(), metrics: s.enum(['real', 'approximate']) }),
    ),
    generic: s.array(s.string()),
  }),
  readOnly: true,
  boardResolution: 'required-or-active',
  handler(ctx) {
    const tx = requireTx(ctx.tx);
    return {
      bundled: BUNDLED_FONT_FAMILIES.map((family) => ({ family, weights: [...BUNDLED_FONT_WEIGHTS] })),
      registered: (tx.doc.fonts ?? []).map((f) => ({
        family: f.family,
        weight: f.weight,
        style: f.style,
        assetId: f.assetId,
        metrics: f.metrics ? ('real' as const) : ('approximate' as const),
      })),
      generic: [...GENERIC_FONT_FAMILIES],
    };
  },
};

interface RemoveInput {
  board?: string;
  family: string;
  weight?: number;
  style?: 'normal' | 'italic';
}

const removeTool: ToolDefinition<RemoveInput, { removed: number }> = {
  name: 'openboard.font.remove',
  description:
    'Remove registered font faces of `family` (case-insensitive), optionally only one `weight` and/or `style`. Text that uses the family falls back to sans-serif (unless the family is installed). Destructive.',
  inputSchema: s.object({ board: boardProp(), family: s.string({ minLength: 1 }), weight: s.opt(weightSchema()), style: s.opt(styleSchema()) }),
  outputSchema: s.object({ removed: s.integer({ min: 0 }) }),
  destructive: true,
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = requireTx(ctx.tx);
    const current = tx.doc.fonts ?? [];
    const key = input.family.trim().toLowerCase();
    const drop = (f: RegisteredFont): boolean =>
      f.family.toLowerCase() === key && (input.weight === undefined || f.weight === input.weight) && (input.style === undefined || f.style === input.style);
    const gone = current.filter(drop);
    if (gone.length === 0) throw new ToolFailure('not_found', `No registered font matches "${input.family}"`);
    const kept = current.filter((f) => !drop(f));
    tx.setFonts(kept);
    // Drop font files no remaining face uses (an asset may back several faces).
    for (const id of new Set(gone.map((f) => f.assetId))) {
      if (!kept.some((f) => f.assetId === id) && tx.doc.assets.some((a) => a.id === id)) tx.removeAsset(id);
    }
    return { removed: gone.length };
  },
};

export interface FontToolOptions {
  /** Decompressors for WOFF (zlib) and WOFF2 (brotli); the host passes Node's zlib. */
  decoders?: FontDecoders;
}

export function registerFontTools(registry: Pick<DefaultToolRegistry, 'register'>, options: FontToolOptions = {}): void {
  registry.register(registerTool(options.decoders ?? {}));
  registry.register(listTool);
  registry.register(removeTool);
}
