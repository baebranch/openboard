import { describe, expect, it } from 'vitest';
import type { Element, Gradient, Shadow } from '../../core/model';
import {
  buildAddShadow,
  buildBorderSide,
  buildDashCommit,
  buildGradientCommit,
  buildGradientStop,
  buildGradientStops,
  buildGradientType,
  buildRemoveShadow,
  buildShadowEdit,
  DEFAULT_DROP_SHADOW,
  defaultGradient,
  sharedStyleValue,
} from './effects-model';

const rect = (id: string, style: Record<string, unknown> = {}): Element =>
  ({
    id, type: 'rectangle', x: 0, y: 0, width: 100, height: 50, rotation: 0,
    style: { fill: '#ffffff', stroke: '#000000', strokeWidth: 2, strokeStyle: 'solid', opacity: 100, cornerRadius: 0, ...style },
  }) as Element;

const setOf = (c: { ok: boolean; op?: { input: { ids: string[]; set: Record<string, unknown> } } }) => {
  if (!c.ok || !c.op) throw new Error('expected an accepted commit');
  return c.op.input.set;
};

describe('effects panel model', () => {
  it('adds, edits and removes shadows as one update each', () => {
    const els = [rect('a'), rect('b')];
    const added = buildAddShadow(els, [], 'drop');
    expect(added.ok && added.op.input.ids).toEqual(['a', 'b']);
    expect(setOf(added)).toEqual({ shadows: [DEFAULT_DROP_SHADOW] });
    const list: Shadow[] = [DEFAULT_DROP_SHADOW];
    expect(setOf(buildShadowEdit(els, list, 0, 'blur', '30'))).toEqual({ shadows: [{ ...DEFAULT_DROP_SHADOW, blur: 30 }] });
    expect(setOf(buildShadowEdit(els, list, 0, 'color', '#ff000080'))['shadows']).toEqual([{ ...DEFAULT_DROP_SHADOW, color: '#ff000080' }]);
    expect(setOf(buildRemoveShadow(els, list, 0))).toEqual({ shadows: null });
  });

  it('rejects invalid shadow input with a message', () => {
    const list: Shadow[] = [DEFAULT_DROP_SHADOW];
    const els = [rect('a')];
    for (const [key, raw] of [['blur', '-1'], ['blur', 'x'], ['color', 'blue'], ['opacity', '200']] as const) {
      const r = buildShadowEdit(els, list, 0, key, raw);
      expect(r.ok, `${key}=${raw}`).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
    }
    expect(buildAddShadow(els, Array.from({ length: 8 }, () => DEFAULT_DROP_SHADOW)).ok).toBe(false);
  });

  it('edits gradients: type switch keeps stops, stops are edited in percent, at least two remain', () => {
    const els = [rect('a')];
    const g: Gradient = defaultGradient('linear', '#000000', '#ffffff');
    const radial = setOf(buildGradientType(els, 'fillGradient', g, 'radial'))['fillGradient'] as Gradient;
    expect(radial.type).toBe('radial');
    expect(radial.stops).toEqual(g.stops);
    expect(radial).not.toHaveProperty('angle');
    const moved = setOf(buildGradientStop(els, 'fillGradient', g, 1, 'offset', '75'))['fillGradient'] as Gradient;
    expect(moved.stops[1]!.offset).toBe(0.75);
    expect(buildGradientStop(els, 'fillGradient', g, 1, 'offset', '150').ok).toBe(false);
    expect(buildGradientStops(els, 'fillGradient', g, { remove: 0 }).ok).toBe(false);
    const three = setOf(buildGradientStops(els, 'strokeGradient', g, { add: true }))['strokeGradient'] as Gradient;
    expect(three.stops).toHaveLength(3);
    expect(setOf(buildGradientCommit(els, 'fillGradient', null))).toEqual({ fillGradient: null });
  });

  it('seeds per-side borders from the stroke width', () => {
    const r = buildBorderSide([rect('a')], 2, '4');
    expect(setOf(r)).toEqual({ borderWidths: [2, 2, 4, 2] });
    const mixed = buildBorderSide([rect('a'), rect('b', { borderWidths: [1, 1, 1, 1] })], 0, '3');
    expect(mixed.ok).toBe(false);
    expect(buildBorderSide([rect('a')], 0, '500').ok).toBe(false);
  });

  it('parses and clears custom dashes', () => {
    expect(setOf(buildDashCommit([rect('a')], '6 4'))).toEqual({ strokeDash: [6, 4] });
    expect(setOf(buildDashCommit([rect('a')], '6, 4'))).toEqual({ strokeDash: [6, 4] });
    expect(setOf(buildDashCommit([rect('a')], ''))).toEqual({ strokeDash: null });
    expect(buildDashCommit([rect('a')], '6').ok).toBe(false);
  });

  it('reports mixed values across a selection', () => {
    expect(sharedStyleValue([rect('a', { shadows: [DEFAULT_DROP_SHADOW] }), rect('b')], 'shadows').mixed).toBe(true);
    expect(sharedStyleValue([rect('a'), rect('b')], 'shadows')).toEqual({ mixed: false, value: undefined });
  });
});
