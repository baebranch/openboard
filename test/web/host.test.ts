/**
 * Web demo host (src/web/host.ts) under Node: the same message protocol as the VS Code webview,
 * edits through the shared registry, undo/redo, open/new/save, exports as downloads, and the sample board.
 */
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { parse } from '../../src/core/format/parser';
import { buildBoardSchema } from '../../src/core/schema/board';
import { buildMessageSchemas } from '../../src/core/schema/messages';
import type { HostToWebview, MessageValidators } from '../../src/shared/messages';
import { WEB_BOARD_PATH, WebHost } from '../../src/web/host';
import { buildSampleBoard } from '../../src/web/sample';

const ajv = new Ajv({ strict: false, discriminator: true });
const schemas = buildMessageSchemas();
const messageValidators = {
  validateWebviewToHost: ajv.compile(schemas['validateWebviewToHost']!),
  validateHostToWebview: ajv.compile(schemas['validateHostToWebview']!),
} as MessageValidators;
const validateBoard = ajv.compile(buildBoardSchema());

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(initial?: string) {
  const posted: HostToWebview[] = [];
  const downloads: { name: string; mime: string; bytes: Uint8Array }[] = [];
  const stored: string[] = [];
  const host = new WebHost(
    {
      validateBoard,
      messageValidators,
      rasterize: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      download: (name, bytes, mime) => downloads.push({ name, bytes, mime }),
      persist: (t) => stored.push(t),
    },
    (m) => posted.push(m),
    initial,
  );
  return { host, posted, downloads, stored };
}

const rect = { type: 'rectangle', id: 'r', x: 0, y: 0, width: 100, height: 60 };

describe('WebHost', () => {
  it('answers ready with init, and applies ops through the registry with an ack', async () => {
    const { host, posted } = setup();
    host.receive({ type: 'ready' });
    expect(posted[0]).toMatchObject({ type: 'init', readOnly: false });
    host.receive({ type: 'op', gestureId: 'g1', tool: 'openboard.element.create', input: { elements: [rect] } });
    await flush();
    const ack = posted.find((m) => m.type === 'ack');
    expect(ack).toMatchObject({ type: 'ack', gestureId: 'g1' });
    expect((ack as { patches: unknown[] }).patches.length).toBeGreaterThan(0);
    expect(host.model!.getDocument().elements.map((e) => e.id)).toEqual(['r']);
    expect(host.isDirty).toBe(true);
    expect(host.canUndo).toBe(true);
  });

  it('drops patches until the editor UI is ready (init carries the document)', async () => {
    const { host, posted } = setup();
    await host.registry.invoke('openboard.element.create', { elements: [rect] });
    expect(posted).toEqual([]);
    host.receive({ type: 'ready' });
    expect((posted[0] as { doc: { elements: unknown[] } }).doc.elements).toHaveLength(1);
  });

  it('undoes and redoes, broadcasting the change', async () => {
    const { host, posted } = setup();
    host.receive({ type: 'ready' });
    await host.registry.invoke('openboard.element.create', { elements: [rect] });
    posted.length = 0;
    expect(host.undo()).toBe(true);
    expect(host.model!.getDocument().elements).toHaveLength(0);
    expect(posted.some((m) => m.type === 'patch')).toBe(true);
    expect(host.redo()).toBe(true);
    expect(host.model!.getDocument().elements).toHaveLength(1);
    expect(host.redo()).toBe(false);
  });

  it('saves by downloading the board file, autosaves, and opens saved text', async () => {
    const { host, downloads, stored } = setup();
    await host.registry.invoke('openboard.element.create', { elements: [rect] });
    host.save();
    expect(downloads[0]).toMatchObject({ name: 'board.openboard', mime: 'application/json' });
    expect(host.isDirty).toBe(false);
    const text = stored[stored.length - 1]!;
    expect(parse(text, { validator: validateBoard }).ok).toBe(true);

    const other = setup(text);
    expect(other.host.model!.getDocument().elements.map((e) => e.id)).toEqual(['r']);
    expect(other.host.open('{ not json')).toMatch(/not a valid OpenBoard board/);
    expect(other.host.model!.getDocument().elements).toHaveLength(1);
    other.host.newBoard();
    expect(other.host.model!.getDocument().elements).toHaveLength(0);
  });

  it('turns exports into downloads and keeps one board', async () => {
    const { host, downloads, posted } = setup();
    host.receive({ type: 'ready' });
    await host.registry.invoke('openboard.element.create', { elements: [rect] });
    // From the editor UI (no path): downloaded with a default name.
    host.receive({ type: 'op', gestureId: 'g2', tool: 'openboard.export', input: { format: 'svg' } });
    await flush();
    await flush();
    expect(downloads.map((d) => [d.name, d.mime])).toEqual([['board.svg', 'image/svg+xml']]);
    // From an agent with a path: the file name is used.
    const png = (await host.registry.invoke('openboard.export', { format: 'png', path: 'out/shot.png' })) as { results: { path: string }[] };
    expect(png.results[0]!.path).toBe('out/shot.png');
    expect(downloads[1]).toMatchObject({ name: 'shot.png', mime: 'image/png' });
    // Without a path the data comes back as base64.
    const data = (await host.registry.invoke('openboard.export', { format: 'svg' })) as { results: { data: string }[] };
    expect(data.results[0]!.data.length).toBeGreaterThan(0);
    expect(((await host.registry.invoke('openboard.board.list', {})) as { boards: unknown[] }).boards).toEqual([{ path: WEB_BOARD_PATH, dirty: true }]);
    expect(((await host.registry.invoke('openboard.board.create', { path: '/x.openboard' })) as { error: { code: string } }).error).toBeDefined();
    expect(posted.filter((m) => m.type === 'notice')).toEqual([]);
  });

  it('builds the sample board with a clean history', async () => {
    const { host } = setup();
    await host.seed(buildSampleBoard);
    const doc = host.model!.getDocument();
    expect(doc.elements.length).toBeGreaterThan(20);
    expect(doc.elements.find((e) => e.id === 'screen')!.style.fill).toBe('token:surface-muted');
    expect(host.canUndo).toBe(false);
    expect(host.isDirty).toBe(false);
    const lint = (await host.registry.invoke('openboard.board.lint', { rules: ['missing-font', 'text-overflow'] })) as { findings: { severity: string }[] };
    expect(lint.findings.filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('refuses WOFF2 font files with a clear message (no Brotli on the web)', async () => {
    const { host } = setup();
    const woff2 = new Uint8Array(64);
    woff2.set([0x77, 0x4f, 0x46, 0x32], 0);
    const b64 = Buffer.from(woff2).toString('base64');
    const r = (await host.registry.invoke('openboard.font.register', { data: b64 })) as { error?: { message: string } };
    expect(r.error?.message).toMatch(/WOFF2 files are not supported here; use a TTF, OTF or WOFF file/);
  });
});
