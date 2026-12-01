/**
 * Slices 3 to 5 of the design-quality roadmap through the full registry: preview diffs, lint, tolerant
 * batches, named styles, number-token bindings, UI helpers, wrapping/grid layout, alignSelf, min/max
 * sizes, constraints, token effect colors and schema versioning.
 */
import { describe, expect, it } from 'vitest';
import { buildFullRegistry } from '../../../test/helpers/registry';
import { getBoardValidator } from '../../../test/helpers/validator';
import { parse, serialize } from '../format';
import { effectiveSchemaVersion } from '../format/schema-version';
import type { BoardDocument, Element } from '../model/types';
import { renderToSvg } from '../export/svg';
import { UI_COMPONENTS } from '../ui/components';

const setup = () => {
  const f = buildFullRegistry({ spy: false });
  const run = (name: string, input: unknown) => f.registry.invoke(name, input) as Promise<any>;
  const el = (id: string): any => f.model.getDocument().elements.find((e) => e.id === id);
  return { ...f, run, el };
};

const rect = (id: string, extra: Record<string, unknown> = {}) => ({ type: 'rectangle', id, x: 0, y: 0, width: 100, height: 60, ...extra });

describe('preview diff (board.preview compareTo)', () => {
  it('reports added, changed and removed ids since a snapshot', async () => {
    const { run } = setup();
    await run('openboard.element.create', { elements: [rect('a'), rect('b', { x: 200 })] });
    const first = await run('openboard.board.preview', {});
    expect(first.error).toBeUndefined();
    expect(typeof first.snapshot).toBe('string');
    await run('openboard.element.update', { ids: ['a'], set: { fill: '#ff0000' } });
    await run('openboard.element.delete', { ids: ['b'] });
    await run('openboard.element.create', { elements: [rect('c', { x: 400 })] });
    const second = await run('openboard.board.preview', { compareTo: first.snapshot });
    expect(second.changes).toMatchObject({ added: ['c'], removed: ['b'], changed: ['a'], truncated: false });
    expect(second.changes.summary).toContain('1 added');
    const bad = await run('openboard.board.preview', { compareTo: 'nope' });
    expect(bad.error.code).toBe('not_found');
  });
});

describe('board.lint', () => {
  it('finds overflowing text, low contrast and hard-coded token colors, with fixes', async () => {
    const { run } = setup();
    await run('openboard.token.create', { category: 'colors', name: 'brand', value: '#4f46e5' });
    await run('openboard.element.create', {
      elements: [
        { type: 'text', id: 't', x: 0, y: 0, width: 40, height: 10, text: 'This text is far too long for its box', fontFamily: 'Inter' },
        { type: 'text', id: 'pale', x: 0, y: 100, width: 300, height: 40, text: 'Pale', fontFamily: 'Inter', textColor: '#eeeeee' },
        rect('r', { x: 400, fill: '#4f46e5' }),
      ],
    });
    const r = await run('openboard.board.lint', {});
    expect(r.error).toBeUndefined();
    const rules = r.findings.map((f: any) => `${f.rule}:${f.ids[0]}`);
    expect(rules).toContain('text-overflow:t');
    expect(rules).toContain('low-contrast:pale');
    expect(rules).toContain('hard-coded-color:r');
    expect(r.findings.find((f: any) => f.rule === 'hard-coded-color').fix).toEqual({ fill: 'token:brand' });
    const only = await run('openboard.board.lint', { rules: ['low-contrast'] });
    expect(only.findings.every((f: any) => f.rule === 'low-contrast')).toBe(true);
  });
});

describe('batch continueOnError', () => {
  it('applies the operations that succeed as one undo step and reports the failures', async () => {
    const { run, el, history } = setup();
    await run('openboard.element.create', { elements: [rect('a')] });
    const undoBefore = history.undoCount();
    const r = await run('openboard.batch', {
      continueOnError: true,
      operations: [
        { tool: 'openboard.element.update', input: { ids: ['a'], set: { x: 50 } } },
        { tool: 'openboard.element.update', input: { ids: ['missing'], set: { x: 1 } } },
        { tool: 'openboard.element.update', input: { ids: ['a'], set: { opacity: 500 } } },
        { tool: 'openboard.element.update', input: { ids: ['a'], set: { y: 30 } } },
      ],
    });
    expect(r.ok).toBe(true);
    expect(r.errors.map((e: any) => e.index)).toEqual([1, 2]);
    expect(r.results[1]).toBeNull();
    expect([el('a').x, el('a').y, el('a').style.opacity]).toEqual([50, 30, 100]);
    expect(history.undoCount()).toBe(undoBefore + 1);
  });

  it('stays atomic by default', async () => {
    const { run, el } = setup();
    await run('openboard.element.create', { elements: [rect('a')] });
    const r = await run('openboard.batch', {
      operations: [
        { tool: 'openboard.element.update', input: { ids: ['a'], set: { x: 50 } } },
        { tool: 'openboard.element.update', input: { ids: ['missing'], set: { x: 1 } } },
      ],
    });
    expect(r.ok).toBe(false);
    expect(el('a').x).toBe(0);
  });
});

describe('named styles', () => {
  it('create, apply, update (restyles linked elements), unlink on explicit edit, delete', async () => {
    const { run, el, history } = setup();
    await run('openboard.element.create', {
      elements: [rect('a'), rect('b', { x: 200 }), { type: 'text', id: 't', x: 0, y: 100, width: 200, height: 30, text: 'Title' }],
    });
    expect((await run('openboard.style.create', { name: 'Brand', kind: 'color', props: { color: '#4f46e5' } })).error).toBeUndefined();
    expect((await run('openboard.style.create', { name: 'Card', kind: 'effect', props: { shadows: [{ type: 'drop', x: 0, y: 4, blur: 12, spread: 0, color: '#000000', opacity: 10 }] } })).error).toBeUndefined();
    expect((await run('openboard.style.create', { name: 'H1', kind: 'text', props: { fontFamily: 'Inter', fontSize: 32, fontWeight: 700 } })).error).toBeUndefined();
    expect((await run('openboard.style.create', { name: 'Brand', kind: 'color', props: { color: '#000' } })).error.code).toBe('duplicate_name');
    expect((await run('openboard.style.create', { name: 'Bad', kind: 'text', props: { shadows: [] } })).error.code).toBe('invalid_input');

    const applied = await run('openboard.style.apply', { ids: ['a', 'b', 't'], slot: 'fill', name: 'Brand' });
    expect(applied.ids).toEqual(['a', 'b']);
    expect(applied.skipped).toEqual(['t']);
    expect(el('a').style.fill).toBe('#4f46e5');
    await run('openboard.element.update', { ids: ['a'], set: { styleRefs: { effect: 'Card' } } });
    expect(el('a').style.shadows).toHaveLength(1);
    expect(el('a').styleRefs).toEqual({ fill: 'Brand', effect: 'Card' });
    await run('openboard.element.update', { ids: ['t'], set: { styleRefs: { text: 'H1' } } });
    expect([el('t').fontSize, el('t').fontWeight, el('t').fontFamily]).toEqual([32, 700, 'Inter']);

    // One update restyles every linked element in one undo step.
    const before = history.undoCount();
    await run('openboard.style.update', { name: 'Brand', kind: 'color', props: { color: '#dc2626' } });
    expect([el('a').style.fill, el('b').style.fill]).toEqual(['#dc2626', '#dc2626']);
    expect(history.undoCount()).toBe(before + 1);

    // Setting a property the style owns unlinks that slot only.
    await run('openboard.element.update', { ids: ['b'], set: { fill: '#00ff00' } });
    expect(el('b').style.fill).toBe('#00ff00');
    expect(el('b').styleRefs).toBeUndefined();

    // Rename relinks; list counts uses.
    await run('openboard.style.update', { name: 'Brand', kind: 'color', newName: 'Primary' });
    expect(el('a').styleRefs.fill).toBe('Primary');
    const listed = await run('openboard.style.list', {});
    expect(listed.styles.find((s: any) => s.name === 'Primary').uses).toBe(1);

    // Unknown styles are rejected.
    expect((await run('openboard.element.update', { ids: ['a'], set: { styleRefs: { fill: 'Nope' } } })).error.code).toBe('invalid_property');

    // Delete unlinks and keeps the values.
    const del = await run('openboard.style.delete', { name: 'Primary', kind: 'color' });
    expect(del.unlinked).toEqual(['a']);
    expect(el('a').style.fill).toBe('#dc2626');
    expect(el('a').styleRefs).toEqual({ effect: 'Card' });
  });

  it('token rename, delete and detach see references inside styles', async () => {
    const { run, el, model } = setup();
    await run('openboard.token.create', { category: 'colors', name: 'brand', value: '#4f46e5' });
    await run('openboard.element.create', { elements: [rect('a')] });
    await run('openboard.style.create', { name: 'Brand', kind: 'color', props: { color: 'token:brand' } });
    await run('openboard.style.apply', { ids: ['a'], slot: 'fill', name: 'Brand' });
    expect(el('a').style.fill).toBe('token:brand');
    expect((await run('openboard.token.list', {})).tokens[0].references).toBe(2);
    await run('openboard.token.rename', { category: 'colors', name: 'brand', newName: 'primary' });
    expect(model.getDocument().styles![0]!.props['color']).toBe('token:primary');
    expect(el('a').style.fill).toBe('token:primary');
    expect((await run('openboard.token.delete', { category: 'colors', name: 'primary' })).error.code).toBe('token_in_use');
    await run('openboard.token.detach', { category: 'colors', name: 'primary' });
    expect(model.getDocument().styles![0]!.props['color']).toBe('#4f46e5');
    expect(el('a').style.fill).toBe('#4f46e5');
  });

  it('round-trips through the board file at schema version 3', async () => {
    const { run, model } = setup();
    await run('openboard.element.create', { elements: [rect('a')] });
    await run('openboard.style.create', { name: 'Brand', kind: 'color', props: { color: '#4f46e5' } });
    await run('openboard.style.apply', { ids: ['a'], slot: 'fill', name: 'Brand' });
    const doc = model.getDocument();
    expect(effectiveSchemaVersion(doc)).toBe(3);
    const text = serialize(doc);
    const back = parse(text, { validator: getBoardValidator() });
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.doc.styles).toEqual(doc.styles);
      expect(back.doc.elements[0]!.styleRefs).toEqual({ fill: 'Brand' });
    }
  });
});

describe('number-token bindings', () => {
  it('binds numeric properties to number tokens; token.update propagates; an explicit value unbinds', async () => {
    const { run, el } = setup();
    await run('openboard.token.create', { category: 'numbers', name: 'radius', value: 12 });
    await run('openboard.token.create', { category: 'numbers', name: 'size.body', value: 15 });
    await run('openboard.element.create', {
      elements: [
        rect('a', { bindings: { cornerRadius: 'token:radius' } }),
        { type: 'text', id: 't', text: 'Hi', bindings: { fontSize: 'token:size.body' } },
      ],
    });
    expect(el('a').style.cornerRadius).toBe(12);
    expect(el('t').fontSize).toBe(15);
    await run('openboard.token.update', { category: 'numbers', name: 'radius', value: 20 });
    expect(el('a').style.cornerRadius).toBe(20);
    // Clamped to half the shorter side.
    await run('openboard.token.update', { category: 'numbers', name: 'radius', value: 500 });
    expect(el('a').style.cornerRadius).toBe(30);
    // Deleting a referenced token is refused.
    expect((await run('openboard.token.delete', { category: 'numbers', name: 'radius' })).error.code).toBe('token_in_use');
    await run('openboard.element.update', { ids: ['a'], set: { cornerRadius: 4 } });
    expect(el('a').style.cornerRadius).toBe(4);
    expect(el('a').bindings).toBeUndefined();
    // Validation.
    expect((await run('openboard.element.update', { ids: ['a'], set: { bindings: { cornerRadius: 'token:missing' } } })).error.code).toBe('invalid_property');
    expect((await run('openboard.element.update', { ids: ['a'], set: { bindings: { x: 'token:radius' } } })).error.code).toBe('invalid_property');
    expect((await run('openboard.element.update', { ids: ['a'], set: { bindings: { fontSize: 'token:radius' } } })).error.code).toBe('invalid_property');
  });
});

describe('ui.create', () => {
  it.each(UI_COMPONENTS.map((c) => [c]))('builds a tokenized %s that passes lint without errors', async (component) => {
    const { run, model } = setup();
    const r = await run('openboard.ui.create', { component, x: 40, y: 40 });
    expect(r.error).toBeUndefined();
    expect(r.ids[0]).toBe(r.id);
    expect(r.tokensCreated.length).toBeGreaterThan(0);
    const doc = model.getDocument();
    const root = doc.elements.find((e) => e.id === r.id)!;
    expect(root.type).toBe('frame');
    expect(root.width).toBeGreaterThan(0);
    const lint = await run('openboard.board.lint', { ids: [r.id], rules: ['text-overflow', 'missing-font', 'low-contrast'] });
    expect(lint.findings.filter((f: any) => f.severity === 'error')).toEqual([]);
    // The board file stays valid.
    expect(parse(serialize(doc), { validator: getBoardValidator() }).ok).toBe(true);
    // Rendering resolves token shadow colors (no raw token: in the SVG).
    const svg = renderToSvg(doc as BoardDocument, doc.elements);
    expect(svg.ok).toBe(true);
    if (svg.ok) expect(svg.value.svg).not.toContain('token:');
  });

  it('keeps existing token values, nests into a layout frame and re-themes on token.update', async () => {
    const { run, model, el } = setup();
    await run('openboard.token.create', { category: 'colors', name: 'accent', value: '#ff5500' });
    const card = await run('openboard.ui.create', { component: 'card', title: 'Plan', action: 'Upgrade' });
    expect(card.tokensCreated).not.toContain('colors:accent');
    const btn = model.getDocument().elements.find((e) => e.type === 'frame' && e.parentId === card.id)!;
    expect(btn.style.fill).toBe('token:accent');
    const inside = await run('openboard.ui.create', { component: 'button', label: 'Go', parentId: card.id });
    expect(el(inside.id).parentId).toBe(card.id);
    await run('openboard.token.update', { category: 'numbers', name: 'radius-md', value: 4 });
    expect(el(inside.id).style.cornerRadius).toBe(4);
    expect((await run('openboard.ui.create', { component: 'button', parentId: 'nope' })).error.code).toBe('not_found');
  });

  /** Children of `parentId` in visual order along the parent's main axis, as names or texts. */
  const visualOrder = (doc: BoardDocument, parentId: string, axis: 'x' | 'y'): string[] =>
    doc.elements
      .filter((e) => e.parentId === parentId)
      .sort((a, b) => a[axis] - b[axis])
      .map((e: any) => (e.type === 'frame' ? e.name : e.runs.map((r: any) => r.text).join('')));

  it('lays out component parts in builder order, whatever their sizes', async () => {
    const { run, model } = setup();
    const nav = await run('openboard.ui.create', { component: 'navbar', title: 'Acme', items: ['Overview', 'Reports', 'Customers'], action: 'New' });
    expect(visualOrder(model.getDocument(), nav.id, 'x')).toEqual(['Acme', 'Links', 'Button / New']);
    // A title that wraps to more lines than the body text still comes first.
    const card = await run('openboard.ui.create', {
      component: 'card',
      width: 200,
      title: 'A very long card title that wraps onto several lines',
      text: 'Short.',
    });
    expect(visualOrder(model.getDocument(), card.id, 'y')).toEqual(['A very long card title that wraps onto several lines', 'Short.']);
  });

  it('appends children created without a position to a stack', async () => {
    const { run, model } = setup();
    await run('openboard.element.create', {
      elements: [
        {
          type: 'frame',
          id: 'screen',
          x: 0,
          y: 0,
          width: 800,
          height: 100,
          layout: { direction: 'vertical', gap: 16, padding: { top: 0, right: 0, bottom: 0, left: 0 }, mainAlign: 'start', crossAlign: 'start' },
          sizing: { width: 'fixed', height: 'hug' },
        },
      ],
    });
    expect(model.getDocument().elements.some((e) => e.id === 'screen')).toBe(true);
    await run('openboard.ui.create', { component: 'navbar', parentId: 'screen', width: 800 });
    await run('openboard.element.create', { elements: [{ type: 'frame', id: 'stats', name: 'Stats', parentId: 'screen', width: 800, height: 300 }] });
    await run('openboard.ui.create', { component: 'table', parentId: 'screen', width: 800 });
    await run('openboard.element.create', { elements: [{ type: 'frame', id: 'a', name: 'A', parentId: 'screen', width: 800, height: 20 }, { type: 'frame', id: 'b', name: 'B', parentId: 'screen', width: 800, height: 400 }] });
    expect(visualOrder(model.getDocument(), 'screen', 'y')).toEqual(['Navbar', 'Stats', 'Table', 'A', 'B']);
  });
});

describe('layout: wrap, grid, alignSelf, min/max', () => {
  const frameWith = (layout: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    type: 'frame',
    id: 'f',
    x: 0,
    y: 0,
    width: 230,
    height: 300,
    layout: { direction: 'horizontal', gap: 10, padding: { top: 0, right: 0, bottom: 0, left: 0 }, mainAlign: 'start', crossAlign: 'start', ...layout },
    ...extra,
  });
  const kid = (id: string, x: number, extra: Record<string, unknown> = {}) => ({ type: 'rectangle', id, x, y: 0, width: 100, height: 40, parentId: 'f', ...extra });

  it('wraps a stack onto new lines with rowGap', async () => {
    const { run, el } = setup();
    const r = await run('openboard.element.create', {
      elements: [frameWith({ wrap: true, rowGap: 20 }, { sizing: { width: 'fixed', height: 'hug' } }), kid('a', 0), kid('b', 110), kid('c', 220)],
    });
    expect(r.error).toBeUndefined();
    expect([el('a').x, el('a').y, el('b').x, el('b').y, el('c').x, el('c').y]).toEqual([0, 0, 110, 0, 0, 60]);
    expect(el('f').height).toBe(100);
  });

  it('places children in grid cells in z-order', async () => {
    const { run, el } = setup();
    const r = await run('openboard.element.create', {
      elements: [
        frameWith({ mode: 'grid', columns: 2, gap: 10, rowGap: 6 }, { width: 210, sizing: { width: 'fixed', height: 'hug' } }),
        kid('a', 500, { sizing: { width: 'fill', height: 'fixed' } }),
        kid('b', 0, { height: 60 }),
        kid('c', 0),
      ],
    });
    expect(r.error).toBeUndefined();
    expect([el('a').x, el('a').y, el('a').width]).toEqual([0, 0, 100]);
    expect([el('b').x, el('b').y]).toEqual([110, 0]);
    expect([el('c').x, el('c').y]).toEqual([0, 66]);
    expect(el('f').height).toBe(106);
    expect((await run('openboard.element.update', { ids: ['f'], set: { layout: { direction: 'horizontal', gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, mainAlign: 'start', crossAlign: 'start', mode: 'grid' } } })).error.code).toBe('invalid_property');
  });

  it('honours alignSelf and min/max on fill children', async () => {
    const { run, el } = setup();
    const r = await run('openboard.element.create', {
      elements: [
        frameWith({ crossAlign: 'start' }, { width: 400, height: 100 }),
        kid('a', 0, { alignSelf: 'end' }),
        kid('b', 150, { alignSelf: 'stretch' }),
        kid('c', 300, { sizing: { width: 'fill', height: 'fixed' }, maxWidth: 120 }),
      ],
    });
    expect(r.error).toBeUndefined();
    expect(el('a').y).toBe(60);
    expect(el('b').height).toBe(100);
    expect(el('c').width).toBe(120);
  });
});

describe('constraints', () => {
  it('moves and stretches children of a resized (non-layout) frame', async () => {
    const { run, el } = setup();
    await run('openboard.element.create', {
      elements: [
        { type: 'frame', id: 'f', x: 0, y: 0, width: 200, height: 100 },
        { type: 'rectangle', id: 'pin', parentId: 'f', x: 150, y: 10, width: 40, height: 20, constraints: { horizontal: 'right', vertical: 'top' } },
        { type: 'rectangle', id: 'bar', parentId: 'f', x: 10, y: 70, width: 180, height: 20, constraints: { horizontal: 'leftRight', vertical: 'bottom' } },
        { type: 'rectangle', id: 'mid', parentId: 'f', x: 80, y: 40, width: 40, height: 20, constraints: { horizontal: 'center', vertical: 'center' } },
        { type: 'rectangle', id: 'free', parentId: 'f', x: 10, y: 10, width: 20, height: 20 },
      ],
    });
    await run('openboard.element.update', { ids: ['f'], set: { width: 400, height: 200 } });
    expect([el('pin').x, el('pin').y]).toEqual([350, 10]);
    expect([el('bar').x, el('bar').y, el('bar').width]).toEqual([10, 170, 380]);
    expect([el('mid').x, el('mid').y]).toEqual([180, 90]);
    expect([el('free').x, el('free').y]).toEqual([10, 10]);
    expect((await run('openboard.element.update', { ids: ['pin'], set: { constraints: { horizontal: 'sideways', vertical: 'top' } } })).error.code).toBe('invalid_property');
  });
});

describe('effect colors accept token references', () => {
  it('resolves token shadow and gradient colors per mode in the renderer', async () => {
    const { run, model } = setup();
    await run('openboard.token.create', { category: 'colors', name: 'glow', value: { light: '#112233', dark: '#445566' } });
    const r = await run('openboard.element.create', {
      elements: [
        rect('a', {
          shadows: [{ type: 'drop', x: 0, y: 2, blur: 8, spread: 0, color: 'token:glow' }],
          fillGradient: { type: 'linear', stops: [{ offset: 0, color: 'token:glow' }, { offset: 1, color: '#ffffff' }] },
        }),
      ],
    });
    expect(r.error).toBeUndefined();
    const doc = model.getDocument();
    const light = renderToSvg(doc, doc.elements as Element[], { tokenMode: 'light' });
    const dark = renderToSvg(doc, doc.elements as Element[], { tokenMode: 'dark' });
    expect(light.ok && dark.ok).toBe(true);
    if (light.ok && dark.ok) {
      expect(light.value.svg).toContain('#112233');
      expect(dark.value.svg).toContain('#445566');
      expect(light.value.svg).not.toContain('token:');
    }
  });
});
