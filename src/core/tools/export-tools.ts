/**
 * `openboard.export` and `openboard.board.preview` (Req 12.1, 12.2, 13.14, 13.15).
 * The core cannot rasterize or write files; both are injected through `ExportHost`.
 * Both tools are `async` board tools: they read the resolved model without a transaction.
 */
import { serialize } from '../format/serializer';
import { base64Encode } from '../format/sha256';
import { intersects, rotatedBounds } from '../model/geometry';
import type { BoardDocument, Bounds, Element } from '../model/types';
import {
  EXPORT_FORMATS,
  prepareExport,
  renderToSvg,
  selectFrameScopes,
  writePdf,
  type ExportFormat,
  type ExportOptions,
  type ExportScope,
} from '../export';
import { embedDocument } from '../export/png-chunk';
import type { FontFaceData } from '../text/fonts';
import { diffSnapshot, takeSnapshot, type PreviewChanges } from './snapshots';
import { ToolFailure } from './tool-failure';
import type { PdfPage } from '../export/pdf';
import { EXPORT_MAX_PIXELS, SIZE_LIMIT_MESSAGE } from '../export/scope';
import { framesById, renderFrameSvg, slideFrames } from '../export/slides';
import { s } from '../schema/builder';
import type { DefaultToolRegistry, ToolDefinition } from './registry';

export type RasterFormat = 'png' | 'jpeg' | 'webp';

export interface RasterizeOptions {
  format: RasterFormat;
  scale: number;
  /** SVG size in user units. */
  width: number;
  height: number;
  background: 'transparent' | 'white' | 'theme';
}

/** Host services the core cannot provide itself. */
export interface ExportHost {
  rasterize(svg: string, options: RasterizeOptions): Promise<Uint8Array>;
  writeFile(path: string, bytes: Uint8Array): Promise<void>;
  /** Bundled font files to embed in exports (the host ships them; the core does not). */
  fontFaces?(): readonly FontFaceData[];
}

const MIME: Record<ExportFormat, string> = {
  png: 'image/png',
  svg: 'image/svg+xml',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

const toBase64 = base64Encode;

interface Rendered {
  bytes: Uint8Array;
  width: number;
  height: number;
}

async function renderOne(
  host: ExportHost,
  doc: BoardDocument,
  opts: ExportOptions,
  prepared: { elements: Element[]; bounds?: Bounds; cropped?: boolean },
): Promise<Rendered> {
  const svgRes = renderToSvg(doc, prepared.elements, {
    fontFaces: host.fontFaces?.() ?? [],
    ...(prepared.cropped && prepared.bounds ? { crop: prepared.bounds } : {}),
    padding: opts.padding,
    background: opts.background,
    matchTheme: opts.matchTheme,
    ...(opts.tokenMode ? { tokenMode: opts.tokenMode } : {}),
  });
  if (!svgRes.ok) throw new ToolFailure(svgRes.error.code, svgRes.error.message);
  const { svg, width, height } = svgRes.value;
  const enc = new TextEncoder();
  switch (opts.format) {
    case 'svg':
      return { bytes: enc.encode(svg), width, height };
    case 'pdf': {
      const jpeg = await host.rasterize(svg, { format: 'jpeg', scale: 1, width, height, background: opts.background });
      return { bytes: writePdf([{ width, height, pixelWidth: width, pixelHeight: height, jpeg }]), width, height };
    }
    default: {
      let bytes = await host.rasterize(svg, {
        format: opts.format,
        scale: opts.scale,
        width,
        height,
        background: opts.background,
      });
      if (opts.format === 'png' && opts.embedBoard) bytes = embedDocument(bytes, serialize(doc));
      return { bytes, width: Math.ceil(width * opts.scale), height: Math.ceil(height * opts.scale) };
    }
  }
}

function suffixPath(path: string, index: number): string {
  const dot = path.lastIndexOf('.');
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  const n = String(index + 1);
  return dot > slash + 1 ? `${path.slice(0, dot)}-${n}${path.slice(dot)}` : `${path}-${n}`;
}

interface ExportInput {
  board?: string;
  format?: ExportFormat;
  scope?: 'board' | 'selection' | 'frame' | 'allFrames' | 'frames';
  ids?: string[];
  frameId?: string;
  frameIds?: string[];
  scale?: 1 | 2 | 3 | 4;
  padding?: number;
  background?: 'transparent' | 'white' | 'theme';
  matchTheme?: boolean;
  tokenMode?: 'light' | 'dark' | 'active';
  embedBoard?: boolean;
  excludeMasters?: boolean;
  path?: string;
}

interface ExportResultItem {
  mimeType: string;
  width: number;
  height: number;
  frameId?: string;
  data?: string;
  path?: string;
}

const resultItemSchema = s.object({
  mimeType: s.string(),
  width: s.number(),
  height: s.number(),
  frameId: s.opt(s.string()),
  data: s.opt(s.string()),
  path: s.opt(s.string()),
});

function exportTool(host: ExportHost): ToolDefinition<ExportInput, { results: ExportResultItem[] }> {
  return {
    name: 'openboard.export',
    description:
      'Export the board, a selection (`ids`), a frame (`frameId`), every frame, or slides (`scope`: board | selection | frame | allFrames | frames) as png, svg, jpeg, webp, or pdf. `frames` exports frames cut to their own box in `frameIds` order (default: the slide order, top-level non-master frames in reading order); as pdf it writes ONE file with a page per frame. Options: `scale` 1 to 4, `padding` 0 to 256, `background`, `matchTheme`, `tokenMode` (light | dark | active, default active), `embedBoard` (PNG only), `excludeMasters` (omit Component_Masters, their descendants, and attached connectors). With `path` the files are written there (allFrames adds -1, -2 suffixes) and the result lists paths; otherwise base64 `data` and `mimeType` are returned. allFrames returns one result per Frame.',
    inputSchema: s.object({
      board: s.opt(s.string({ minLength: 1 })),
      format: s.opt(s.enum(EXPORT_FORMATS)),
      scope: s.opt(s.enum(['board', 'selection', 'frame', 'allFrames', 'frames'])),
      ids: s.opt(s.array(s.string(), { minItems: 1 })),
      frameId: s.opt(s.string({ minLength: 1 })),
      frameIds: s.opt(s.array(s.string({ minLength: 1 }), { minItems: 1 })),
      scale: s.opt(s.enum([1, 2, 3, 4])),
      padding: s.opt(s.number()),
      background: s.opt(s.enum(['transparent', 'white', 'theme'])),
      matchTheme: s.opt(s.boolean()),
      tokenMode: s.opt(s.enum(['light', 'dark', 'active'])),
      embedBoard: s.opt(s.boolean()),
      excludeMasters: s.opt(s.boolean()),
      path: s.opt(s.string({ minLength: 1 })),
    }),
    outputSchema: s.object({ results: s.array(resultItemSchema) }),
    writesElsewhere: true,
    boardResolution: 'required-or-active',
    async: true,
    async handler(ctx, input) {
      if (!ctx.model) throw new ToolFailure('no_board', 'No board is available for this tool');
      const doc = ctx.model.getDocument();
      const kind = input.scope ?? 'board';
      if (kind === 'frames') return exportFrames(host, doc, input);
      let scope: ExportScope;
      if (kind === 'selection') {
        if (!input.ids) throw new ToolFailure('invalid_input', 'scope "selection" requires `ids`');
        scope = { kind, ids: input.ids };
      } else if (kind === 'frame') {
        if (!input.frameId) throw new ToolFailure('invalid_input', 'scope "frame" requires `frameId`');
        scope = { kind, id: input.frameId };
      } else scope = { kind };
      const opts: ExportOptions = {
        format: input.format ?? 'png',
        scope,
        scale: input.scale ?? 1,
        padding: input.padding ?? 0,
        background: input.background ?? 'white',
        matchTheme: input.matchTheme ?? false,
        ...(input.tokenMode !== undefined ? { tokenMode: input.tokenMode } : {}),
        ...(input.embedBoard !== undefined ? { embedBoard: input.embedBoard } : {}),
        ...(input.excludeMasters ? { excludeMasters: true } : {}),
      };

      const regions: { frameId?: string; opts: ExportOptions }[] = [];
      const first = prepareExport(doc, opts);
      if (!first.ok) throw new ToolFailure(first.error.code, first.error.message);
      if (kind === 'allFrames') {
        for (const { frame } of selectFrameScopes(doc, { excludeMasters: opts.excludeMasters === true })) {
          regions.push({ frameId: frame.id, opts: { ...opts, scope: { kind: 'frame', id: frame.id } } });
        }
      } else regions.push({ opts });

      const results: ExportResultItem[] = [];
      for (const [i, r] of regions.entries()) {
        const prep = prepareExport(doc, r.opts);
        if (!prep.ok) throw new ToolFailure(prep.error.code, prep.error.message);
        const out = await renderOne(host, doc, r.opts, prep.value);
        const item: ExportResultItem = { mimeType: MIME[opts.format], width: out.width, height: out.height };
        if (r.frameId !== undefined) item.frameId = r.frameId;
        if (input.path !== undefined) {
          const target = kind === 'allFrames' ? suffixPath(input.path, i) : input.path;
          await host.writeFile(target, out.bytes);
          item.path = target;
        } else item.data = toBase64(out.bytes);
        results.push(item);
      }
      return { results };
    },
  };
}

/**
 * Slides export (`scope: "frames"`): each frame cut to its own box, in `frameIds` order (default:
 * the slide order, top-level non-master frames in reading order). PDF writes ONE file with one page
 * per frame; other formats write one file per frame (`-1`, `-2` suffixes), like allFrames.
 */
async function exportFrames(host: ExportHost, doc: BoardDocument, input: ExportInput): Promise<{ results: ExportResultItem[] }> {
  const format = input.format ?? 'pdf';
  const scale = input.scale ?? 1;
  const background = input.background ?? 'white';
  let frames: Element[];
  if (input.frameIds) {
    const r = framesById(doc.elements, input.frameIds);
    if (r.missing.length > 0) throw new ToolFailure('not_found', `Not a frame: ${r.missing.join(', ')}`);
    frames = r.frames;
  } else frames = slideFrames(doc.elements);
  if (frames.length === 0) throw new ToolFailure('empty-scope', 'There are no frames to export.');
  for (const f of frames) {
    if (Math.ceil(f.width * scale) > EXPORT_MAX_PIXELS || Math.ceil(f.height * scale) > EXPORT_MAX_PIXELS) {
      throw new ToolFailure('size-limit', SIZE_LIMIT_MESSAGE);
    }
  }
  const render = (f: Element) => {
    const r = renderFrameSvg(doc, f, {
      fontFaces: host.fontFaces?.() ?? [],
      background,
      matchTheme: input.matchTheme ?? false,
      ...(input.tokenMode ? { tokenMode: input.tokenMode } : {}),
    });
    if (!r.ok) throw new ToolFailure(r.error.code, r.error.message);
    return r.value;
  };
  const save = async (bytes: Uint8Array, item: ExportResultItem, target: string | undefined): Promise<ExportResultItem> => {
    if (target !== undefined) {
      await host.writeFile(target, bytes);
      return { ...item, path: target };
    }
    return { ...item, data: toBase64(bytes) };
  };

  if (format === 'pdf') {
    const pages: PdfPage[] = [];
    for (const f of frames) {
      const { svg, width, height } = render(f);
      const jpeg = await host.rasterize(svg, { format: 'jpeg', scale, width, height, background });
      pages.push({ width, height, pixelWidth: Math.ceil(width * scale), pixelHeight: Math.ceil(height * scale), jpeg });
    }
    const first = pages[0]!;
    return { results: [await save(writePdf(pages), { mimeType: MIME.pdf, width: first.width, height: first.height }, input.path)] };
  }

  const results: ExportResultItem[] = [];
  for (const [i, f] of frames.entries()) {
    const { svg, width, height } = render(f);
    const enc = new TextEncoder();
    const bytes =
      format === 'svg' ? enc.encode(svg) : await host.rasterize(svg, { format, scale, width, height, background });
    const w = format === 'svg' ? width : Math.ceil(width * scale);
    const h = format === 'svg' ? height : Math.ceil(height * scale);
    const target = input.path !== undefined && frames.length > 1 ? suffixPath(input.path, i) : input.path;
    results.push(await save(bytes, { mimeType: MIME[format], width: w, height: h, frameId: f.id }, target));
  }
  return { results };
}

interface PreviewInput {
  board?: string;
  region?: { x: number; y: number; width: number; height: number };
  frameId?: string;
  ids?: string[];
  scale?: 1 | 2 | 3 | 4;
  padding?: number;
  tokenMode?: 'light' | 'dark' | 'active';
  compareTo?: string;
}

interface PreviewOutput {
  mimeType: string;
  data: string;
  width: number;
  height: number;
  /** Pass as `compareTo` on a later preview to get the changes since this one. */
  snapshot: string;
  changes?: PreviewChanges;
}

const previewSchema = () =>
  s.object({
    mimeType: s.string(),
    data: s.string(),
    width: s.number(),
    height: s.number(),
    snapshot: s.string(),
    changes: s.opt(
      s.object({
        added: s.array(s.string()),
        removed: s.array(s.string()),
        changed: s.array(s.string()),
        truncated: s.boolean(),
        summary: s.string(),
      }),
    ),
  });

function previewTool(host: ExportHost): ToolDefinition<PreviewInput, PreviewOutput> {
  return {
    name: 'openboard.board.preview',
    description:
      'Render a PNG preview of the whole board, a frame (`frameId`, cut to the frame), elements (`ids`) or a `region` ({x, y, width, height}; elements intersecting it are drawn), optionally in a `tokenMode` (light | dark | active). Returns base64 PNG `data` with `mimeType`, shown as an image. Also returns a `snapshot` id: pass it as `compareTo` on the next preview to get `changes` (ids added, removed and changed since then). Use it after every edit to check your work. Read-only.',
    inputSchema: s.object({
      board: s.opt(s.string({ minLength: 1 })),
      region: s.opt(
        s.object({ x: s.number(), y: s.number(), width: s.number({ min: 0 }), height: s.number({ min: 0 }) }),
      ),
      frameId: s.opt(s.string({ minLength: 1 })),
      ids: s.opt(s.array(s.string({ minLength: 1 }), { minItems: 1, maxItems: 1000 })),
      scale: s.opt(s.enum([1, 2, 3, 4])),
      padding: s.opt(s.number()),
      tokenMode: s.opt(s.enum(['light', 'dark', 'active'])),
      compareTo: s.opt(s.string({ minLength: 1 })),
    }),
    outputSchema: previewSchema(),
    readOnly: true,
    boardResolution: 'required-or-active',
    async: true,
    async handler(ctx, input) {
      if (!ctx.model) throw new ToolFailure('no_board', 'No board is available for this tool');
      const doc = ctx.model.getDocument();
      let scope: ExportScope = { kind: 'board' };
      if (input.frameId !== undefined) {
        const f = doc.elements.find((e) => e.id === input.frameId);
        if (!f || f.type !== 'frame') throw new ToolFailure('not_found', `Not a frame: ${input.frameId}`);
        scope = { kind: 'frame', id: f.id };
      } else if (input.ids) {
        const known = new Set(doc.elements.map((e) => e.id));
        const missing = input.ids.filter((id) => !known.has(id));
        if (missing.length > 0) throw new ToolFailure('not_found', `Unknown element ids: ${missing.slice(0, 10).join(', ')}`);
        scope = { kind: 'selection', ids: input.ids };
      } else if (input.region) {
        const region = input.region;
        const ids = doc.elements.filter((e) => intersects(rotatedBounds(e), region)).map((e) => e.id);
        scope = { kind: 'selection', ids };
      }
      const opts: ExportOptions = {
        format: 'png',
        scope,
        scale: input.scale ?? 1,
        padding: input.padding ?? 0,
        background: 'white',
        matchTheme: false,
        ...(input.tokenMode ? { tokenMode: input.tokenMode } : {}),
      };
      // The diff is computed before rendering so an empty scope still reports what changed.
      const snap = takeSnapshot(ctx.model, doc);
      const changes = input.compareTo !== undefined ? diffSnapshot(ctx.model, input.compareTo, snap.fingerprints) : undefined;
      const prep = prepareExport(doc, opts);
      if (!prep.ok) throw new ToolFailure(prep.error.code, prep.error.message);
      const out = await renderOne(host, doc, opts, prep.value);
      return {
        mimeType: MIME.png,
        data: toBase64(out.bytes),
        width: out.width,
        height: out.height,
        snapshot: snap.id,
        ...(changes ? { changes } : {}),
      };
    },
  };
}

export function exportTools(host: ExportHost): ToolDefinition[] {
  return [exportTool(host), previewTool(host)];
}

export function registerExportTools(registry: Pick<DefaultToolRegistry, 'register'>, host: ExportHost): void {
  for (const t of exportTools(host)) registry.register(t);
}
