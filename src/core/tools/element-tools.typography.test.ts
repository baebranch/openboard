import { describe, expect, it } from 'vitest';
import { effectiveSchemaVersion } from '../format/schema-version';
import { runLayoutPass } from '../layout/run-layout-pass';
import type { BoardDocument, Element } from '../model/types';
import { BoardModel, UndoHistory } from '../ops';
import { layoutText } from '../text/layout';
import { registerElementTools } from './element-tools';
import { DefaultToolRegistry } from './registry';

const doc = (): BoardDocument => ({ schemaVersion: 1, meta: { id: 'b' }, viewport: { x: 0, y: 0, zoom: 1 }, elements: [], assets: [], library: [] });

function setup() {
  const model = new BoardModel('/b.openboard', doc());
  const history = new UndoHistory();
  model.history = history;
  const reg = new DefaultToolRegistry({ resolver: { resolve: () => ({ ok: true, model }) } });
  registerElementTools(reg);
  const run = (name: string, input: unknown) => reg.invoke(name, input) as Promise<any>;
  return { model, history, run };
}

const el = (m: BoardModel, id: string): Record<string, unknown> => m.getDocument().elements.find((e) => e.id === id) as unknown as Record<string, unknown>;

describe('typography properties', () => {
  it('creates text with every typography field and per-run styles', async () => {
    const { model, run } = setup();
    const g = { type: 'linear', stops: [{ offset: 0, color: '#000000' }, { offset: 1, color: '#ffffff' }] };
    const r = await run('openboard.element.create', {
      elements: [
        {
          id: 't', type: 'text', fontFamily: 'Inter', letterSpacing: -0.5, lineHeight: 1.4, paragraphSpacing: 8, textTransform: 'uppercase',
          textDecoration: 'underline', maxLines: 2, textFit: 'shrink', textGradient: g,
          runs: [{ text: 'Price ' }, { text: '$9', fontWeight: 700, color: 'token:brand' }, { text: ' old', strike: true }],
        },
      ],
    });
    expect(r.error).toBeUndefined();
    expect(el(model, 't')).toMatchObject({ letterSpacing: -0.5, lineHeight: 1.4, paragraphSpacing: 8, textTransform: 'uppercase', maxLines: 2, textFit: 'shrink' });
    expect(effectiveSchemaVersion(model.getDocument())).toBe(3);
  });

  it('names the failing field and member, and changes nothing', async () => {
    const { model, run } = setup();
    await run('openboard.element.create', { elements: [{ id: 't', type: 'text', text: 'x' }] });
    const before = model.getDocument();
    const cases: [Record<string, unknown>, string][] = [
      [{ lineHeight: 0 }, '"lineHeight" must be a number from 0.5 to 5'],
      [{ maxLines: 1.5 }, '"maxLines" must be an integer'],
      [{ textTransform: 'shout' }, '"textTransform" must be one of'],
      [{ runs: [{ text: 'a', color: 'red' }] }, '"runs[0].color"'],
      [{ runs: [{ text: 'a', fontWeight: 450 }] }, '"runs[0].fontWeight"'],
    ];
    for (const [set, msg] of cases) {
      const res = await run('openboard.element.update', { ids: ['t'], set });
      expect(res.error?.code, JSON.stringify(set)).toBe('invalid_property');
      expect(res.error?.message).toContain(msg);
    }
    expect(model.getDocument()).toBe(before);
    expect((await run('openboard.element.create', { elements: [{ type: 'rectangle', letterSpacing: 1 }] })).error?.code).toBe('unknown_property');
  });

  it('removes a field with null and undo restores it', async () => {
    const { model, history, run } = setup();
    await run('openboard.element.create', { elements: [{ id: 't', type: 'text', text: 'x', maxLines: 3 }] });
    await run('openboard.element.update', { ids: ['t'], set: { maxLines: null } });
    expect(el(model, 't')).not.toHaveProperty('maxLines');
    history.undo(model);
    expect(el(model, 't')['maxLines']).toBe(3);
  });
});

describe('hug uses the Renderer layout', () => {
  it('sizes hug text with real metrics, letter spacing and the sticky padding', () => {
    const base = { x: 0, y: 0, width: 10, height: 10, rotation: 0, style: { fill: 'theme:default', stroke: 'theme:default', strokeWidth: 1, strokeStyle: 'solid', opacity: 100, cornerRadius: 0 } };
    const sticky = { ...base, id: 's', type: 'sticky', runs: [{ text: 'Hug me' }], fontFamily: 'Inter', fontSize: 20, align: 'left', letterSpacing: 1, sizing: { width: 'hug', height: 'hug' } } as unknown as Element;
    const out = runLayoutPass({ ...doc(), elements: [sticky] }).doc.elements[0]!;
    const l = layoutText({ runs: [{ text: 'Hug me' }], fontFamily: 'Inter', fontSize: 20, width: Infinity, letterSpacing: 1 });
    expect(out.width).toBeCloseTo(l.widestLine + 16, 1);
    expect(out.height).toBeCloseTo(l.height + 16, 1);
  });
});
