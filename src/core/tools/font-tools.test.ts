import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { renderToSvg } from '../export/svg';
import { parse, serialize } from '../format';
import { effectiveSchemaVersion } from '../format/schema-version';
import type { BoardDocument } from '../model/types';
import { BoardModel, UndoHistory } from '../ops';
import { layoutText } from '../text/layout';
import { registerElementTools } from './element-tools';
import { registerFontTools } from './font-tools';
import { DefaultToolRegistry } from './registry';
import { getBoardValidator } from '../../../test/helpers/validator';
import { executeScript } from '../../codemode/execute';
import { ToolSession } from './session';

const decoders = { inflate: (b: Uint8Array) => new Uint8Array(inflateSync(b)), brotli: (b: Uint8Array) => new Uint8Array(brotliDecompressSync(b)) };
const fontB64 = (pkg: string, name: string): string =>
  readFileSync(join(__dirname, '..', '..', '..', 'node_modules', '@fontsource', pkg, 'files', name)).toString('base64');

const doc = (): BoardDocument => ({ schemaVersion: 1, meta: { id: 'b' }, viewport: { x: 0, y: 0, zoom: 1 }, elements: [], assets: [], library: [] });

function setup(installed?: string[]) {
  const model = new BoardModel('/b.openboard', doc());
  const history = new UndoHistory();
  model.history = history;
  const reg = new DefaultToolRegistry({ resolver: { resolve: () => ({ ok: true, model }) } });
  registerElementTools(reg, installed ? { installedFonts: () => installed } : {});
  registerFontTools(reg, { decoders });
  const run = (name: string, input: unknown) => reg.invoke(name, input) as Promise<any>;
  return { model, history, run };
}

describe('font.register / list / remove', () => {
  it('registers a WOFF file under a custom family, stores it as an asset and undoes in one step', async () => {
    const { model, history, run } = setup();
    const r = await run('openboard.font.register', { data: fontB64('inter', 'inter-latin-600-normal.woff'), family: 'Brand Sans' });
    expect(r.error).toBeUndefined();
    expect(r).toMatchObject({ family: 'Brand Sans', weight: 600, style: 'normal', format: 'font/woff', metrics: 'real', replaced: false });
    const d = model.getDocument();
    expect(d.fonts).toHaveLength(1);
    expect(d.assets.find((a) => a.id === r.assetId)?.mime).toBe('font/woff');
    expect(effectiveSchemaVersion(d)).toBe(3);
    history.undo(model);
    expect(model.getDocument().fonts).toBeUndefined();
  });

  it('replaces the same face, lists bundled and registered fonts, and removes faces with their asset', async () => {
    const { model, run } = setup();
    await run('openboard.font.register', { data: fontB64('roboto', 'roboto-latin-400-normal.woff'), family: 'Brand' });
    const again = await run('openboard.font.register', { data: fontB64('roboto', 'roboto-latin-500-normal.woff'), family: 'Brand', weight: 400 });
    expect(again.replaced).toBe(true);
    expect(model.getDocument().fonts).toHaveLength(1);
    const list = await run('openboard.font.list', {});
    expect(list.bundled.map((b: { family: string }) => b.family)).toEqual(['Inter', 'Roboto', 'Open Sans', 'Poppins']);
    expect(list.registered).toEqual([expect.objectContaining({ family: 'Brand', weight: 400, metrics: 'real' })]);
    const removed = await run('openboard.font.remove', { family: 'brand' });
    expect(removed.removed).toBe(1);
    expect(model.getDocument().fonts).toBeUndefined();
    expect(model.getDocument().assets.filter((a) => a.mime.startsWith('font/'))).toEqual([]);
    expect((await run('openboard.font.remove', { family: 'brand' })).error?.code).toBe('not_found');
  });

  it('rejects data that is not a font, and generic family names', async () => {
    const { model, run } = setup();
    const before = model.getDocument();
    expect((await run('openboard.font.register', { data: 'iVBORw0KGgoAAAANSUhEUg==' })).error?.code).toBe('invalid_font');
    expect((await run('openboard.font.register', { data: fontB64('inter', 'inter-latin-400-normal.woff'), family: 'serif' })).error?.code).toBe('invalid_input');
    expect(model.getDocument()).toBe(before);
  });

  it('measures and embeds a registered font, and round-trips the board', async () => {
    const { model, run } = setup();
    await run('openboard.font.register', { data: fontB64('poppins', 'poppins-latin-400-normal.woff'), family: 'Brand' });
    await run('openboard.element.create', { elements: [{ id: 't', type: 'text', text: 'Hello', fontFamily: 'Brand', fontSize: 20 }] });
    const d = model.getDocument();
    const own = layoutText({ runs: [{ text: 'Hello' }], fontFamily: 'Brand', fontSize: 20, width: Infinity, registeredFonts: d.fonts! });
    const poppins = layoutText({ runs: [{ text: 'Hello' }], fontFamily: 'Poppins', fontSize: 20, width: Infinity });
    expect(own.approximate).toBe(false);
    expect(own.widestLine).toBeCloseTo(poppins.widestLine);
    const svg = renderToSvg(d, { kind: 'board' });
    expect(svg.ok && svg.value.svg).toContain("@font-face{font-family:'Brand';font-weight:400;font-style:normal;src:url(data:font/woff;base64,");
    expect(svg.ok && svg.value.svg).toContain("font-family=\"&#39;Brand&#39;, sans-serif\"");
    const text = serialize(d);
    const back = parse(text, { validator: getBoardValidator() });
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.doc.fonts).toEqual(d.fonts);
      expect(serialize(back.doc)).toBe(text);
    }
  });
});

describe('missing-font warnings', () => {
  it('warns on create and update when a font is not bundled, registered or installed', async () => {
    const { run } = setup(['Arial']);
    const created = await run('openboard.element.create', {
      elements: [
        { id: 'a', type: 'text', text: 'x', fontFamily: 'Nonexistent Grotesk' },
        { id: 'b', type: 'text', text: 'y', fontFamily: 'Arial' },
        { id: 'c', type: 'text', text: 'z', fontFamily: 'Inter' },
      ],
    });
    expect(created.warnings).toHaveLength(1);
    expect(created.warnings[0]).toContain('element a');
    expect(created.warnings[0]).toContain('Nonexistent Grotesk');
    expect(created.warnings[0]).toContain('sans-serif');
    const updated = await run('openboard.element.update', { ids: ['b', 'c'], set: { fontFamily: 'Missing Mono' } });
    expect(updated.warnings[0]).toContain('elements b, c');
    const fine = await run('openboard.element.update', { ids: ['a'], set: { fontFamily: 'Poppins' } });
    expect(fine.warnings).toBeUndefined();
  });

  it('does not warn while the installed list is unknown', async () => {
    const { run } = setup();
    const r = await run('openboard.element.create', { elements: [{ type: 'text', text: 'x', fontFamily: 'Whatever' }] });
    expect(r.warnings).toBeUndefined();
  });
});

describe('missing-font warnings in code mode', () => {
  it('logs create warnings and returns update warnings', async () => {
    const model = new BoardModel('/b.openboard', doc(), { history: new UndoHistory() });
    const reg = new DefaultToolRegistry({ resolver: { resolve: () => ({ ok: true, model }) } });
    registerElementTools(reg, { installedFonts: () => ['Arial'] });
    const session = new ToolSession();
    const r = await executeScript(
      {
        code:
          'const b = ob.board(); const ids = await b.create([{ id: "t", type: "text", text: "x", fontFamily: "Gone Sans" }]);' +
          ' const u = await b.update(ids, { fontFamily: "Also Gone" }); return { ids, warnings: u.warnings };',
      },
      {
        invoke: (n, i) => session.invoke(reg, n, i),
        finish: async (commit) => {
          if (commit) session.commit();
          else session.rollback();
        },
      },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.logs.some((l) => l.includes('Gone Sans') && l.includes('sans-serif'))).toBe(true);
    const out = r.result as { ids: string[]; warnings: string[] };
    expect(out.ids).toEqual(['t']);
    expect(out.warnings[0]).toContain('Also Gone');
  });
});
