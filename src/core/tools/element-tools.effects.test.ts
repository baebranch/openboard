import { describe, expect, it } from 'vitest';
import { parse, serialize } from '../format';
import { effectiveSchemaVersion } from '../format/schema-version';
import type { BoardDocument, Element } from '../model/types';
import { BoardModel, UndoHistory } from '../ops';
import { registerElementTools } from './element-tools';
import { DefaultToolRegistry } from './registry';
import { getBoardValidator } from '../../../test/helpers/validator';

const doc = (): BoardDocument => ({
  schemaVersion: 1,
  meta: { id: 'b' },
  viewport: { x: 0, y: 0, zoom: 1 },
  elements: [],
  assets: [],
  library: [],
});

function setup() {
  const model = new BoardModel('/b.openboard', doc());
  const history = new UndoHistory();
  model.history = history;
  const reg = new DefaultToolRegistry({ resolver: { resolve: () => ({ ok: true, model }) } });
  registerElementTools(reg);
  const run = (name: string, input: unknown) => reg.invoke(name, input) as Promise<any>;
  return { model, history, run };
}

const el = (m: BoardModel, id: string): Element => m.getDocument().elements.find((e) => e.id === id)!;

const shadow = { type: 'drop', x: 0, y: 8, blur: 24, spread: -4, color: '#0f172a', opacity: 12 };
const gradient = { type: 'linear', angle: 135, stops: [{ offset: 0, color: '#6366f1' }, { offset: 1, color: '#8b5cf6' }] };

describe('visual effect properties through element.create / element.update', () => {
  it('creates an element with every effect, flat or inside style', async () => {
    const { run, model } = setup();
    const r = await run('openboard.element.create', {
      elements: [
        {
          id: 'card', type: 'rectangle', shadows: [shadow], fillGradient: gradient, strokeGradient: gradient,
          strokeAlign: 'inside', strokeDash: [6, 4], blendMode: 'multiply',
        },
        { id: 'tab', type: 'frame', style: { borderWidths: [0, 0, 2, 0] } },
      ],
    });
    expect(r.error).toBeUndefined();
    const card = el(model, 'card').style;
    expect(card.shadows).toEqual([shadow]);
    expect(card.fillGradient).toEqual(gradient);
    expect(card.strokeAlign).toBe('inside');
    expect(card.strokeDash).toEqual([6, 4]);
    expect(card.blendMode).toBe('multiply');
    expect(el(model, 'tab').style.borderWidths).toEqual([0, 0, 2, 0]);
  });

  it('removes an effect with null and undo restores it', async () => {
    const { run, model, history } = setup();
    await run('openboard.element.create', { elements: [{ id: 'c', type: 'ellipse', shadows: [shadow] }] });
    const r = await run('openboard.element.update', { ids: ['c'], set: { shadows: null, blendMode: 'screen' } });
    expect(r.error).toBeUndefined();
    expect(el(model, 'c').style).not.toHaveProperty('shadows');
    expect(el(model, 'c').style.blendMode).toBe('screen');
    history.undo(model);
    expect(el(model, 'c').style.shadows).toEqual([shadow]);
    expect(el(model, 'c').style).not.toHaveProperty('blendMode');
    history.redo(model);
    expect(el(model, 'c').style).not.toHaveProperty('shadows');
  });

  it('rejects an invalid effect naming the element and member, and changes nothing', async () => {
    const { run, model } = setup();
    await run('openboard.element.create', { elements: [{ id: 'c', type: 'rectangle' }] });
    const before = model.getDocument();
    const r = await run('openboard.element.update', { ids: ['c'], set: { shadows: [{ ...shadow, blur: 900 }] } });
    expect(r.error?.code).toBe('invalid_property');
    expect(r.error?.message).toContain('element c');
    expect(r.error?.message).toContain('[0].blur');
    expect(model.getDocument()).toBe(before);
  });

  it('rejects effects on types that do not support them with unknown_property', async () => {
    const { run } = setup();
    const r = await run('openboard.element.create', { elements: [{ type: 'text', text: 'x', shadows: [shadow] }] });
    expect(r.error?.code).toBe('unknown_property');
    const b = await run('openboard.element.create', { elements: [{ type: 'ellipse', borderWidths: [1, 1, 1, 1] }] });
    expect(b.error?.code).toBe('unknown_property');
  });

  it('accepts blendMode on every type and strokeDash on edges and icons', async () => {
    const { run } = setup();
    const r = await run('openboard.element.create', {
      elements: [
        { type: 'text', text: 'x', blendMode: 'overlay' },
        { type: 'icon', name: 'check', strokeDash: [2, 2] },
      ],
    });
    expect(r.error).toBeUndefined();
  });

  it('bumps the saved schema version to 3 only while an effect is present, and round-trips', async () => {
    const { run, model } = setup();
    await run('openboard.element.create', { elements: [{ id: 'c', type: 'rectangle' }] });
    expect(effectiveSchemaVersion(model.getDocument())).toBe(1);
    await run('openboard.element.update', { ids: ['c'], set: { shadows: [shadow], fillGradient: gradient } });
    expect(effectiveSchemaVersion(model.getDocument())).toBe(3);
    const text = serialize(model.getDocument());
    expect(JSON.parse(text).schemaVersion).toBe(3);
    const back = parse(text, { validator: getBoardValidator() });
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.doc.elements[0]!.style.shadows).toEqual([shadow]);
      expect(back.doc.elements[0]!.style.fillGradient).toEqual(gradient);
      expect(serialize(back.doc)).toBe(text);
    }
    await run('openboard.element.update', { ids: ['c'], set: { shadows: null, fillGradient: null } });
    expect(effectiveSchemaVersion(model.getDocument())).toBe(1);
  });
});
