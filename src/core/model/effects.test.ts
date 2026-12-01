import { describe, expect, it } from 'vitest';
import {
  MAX_SHADOWS,
  validateBlendMode,
  validateBorderWidths,
  validateGradient,
  validateShadows,
  validateStrokeAlign,
  validateStrokeDash,
} from './effects';

const drop = { type: 'drop', x: 0, y: 4, blur: 12, spread: 0, color: '#000000', opacity: 20 };

describe('effect validators', () => {
  it('accepts valid shadows and returns a normalised copy', () => {
    const r = validateShadows([drop, { ...drop, type: 'inner', color: '#ffffff80', opacity: undefined }]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value[0]).toEqual(drop);
      expect(r.value[1]).not.toHaveProperty('opacity');
    }
    expect(validateShadows([]).ok).toBe(true);
    expect(validateShadows([{ ...drop, color: 'token:shadow.soft' }]).ok).toBe(true);
  });

  it('rejects bad shadows naming the member', () => {
    const cases: [unknown, string][] = [
      [{}, '"style.shadows" must be an array'],
      [[{ ...drop, blur: -1 }], 'style.shadows[0].blur'],
      [[{ ...drop, type: 'outer' }], 'style.shadows[0].type'],
      [[{ ...drop, color: 'red' }], 'style.shadows[0].color'],
      [[{ ...drop, color: 'token:' }], 'style.shadows[0].color'],
      [[{ ...drop, color: 'token:a b' }], 'style.shadows[0].color'],
      [[{ ...drop, opacity: 101 }], 'style.shadows[0].opacity'],
      [[{ ...drop, extra: 1 }], 'style.shadows[0].extra'],
      [[drop, 5], 'style.shadows[1]'],
      [Array.from({ length: MAX_SHADOWS + 1 }, () => drop), 'at most'],
    ];
    for (const [v, msg] of cases) {
      const r = validateShadows(v);
      expect(r.ok, JSON.stringify(v)).toBe(false);
      if (!r.ok) expect(r.error).toContain(msg);
    }
  });

  it('validates gradients', () => {
    const g = { type: 'linear', angle: 45, stops: [{ offset: 0, color: '#fff' }, { offset: 1, color: '#000', opacity: 50 }] };
    expect(validateGradient(g, 'g').ok).toBe(true);
    expect(validateGradient({ type: 'radial', center: { x: 0.2, y: 0.8 }, stops: g.stops }, 'g').ok).toBe(true);
    expect(validateGradient({ type: 'angular', stops: g.stops }, 'g').ok).toBe(true);
    const bad: [unknown, string][] = [
      [{ ...g, type: 'diamond' }, 'g.type'],
      [{ ...g, stops: [g.stops[0]] }, 'g.stops'],
      [{ ...g, stops: [{ offset: 2, color: '#fff' }, g.stops[1]] }, 'g.stops[0].offset'],
      [{ ...g, angle: 'up' }, 'g.angle'],
      [{ ...g, center: { x: 2, y: 0 } }, 'g.center.x'],
      [{ ...g, foo: 1 }, 'g.foo'],
      [null, '"g" must be an object'],
    ];
    for (const [v, msg] of bad) {
      const r = validateGradient(v, 'g');
      expect(r.ok, JSON.stringify(v)).toBe(false);
      if (!r.ok) expect(r.error).toContain(msg);
    }
  });

  it('validates borders, dashes, stroke alignment and blend modes', () => {
    expect(validateBorderWidths([0, 0, 1, 0]).ok).toBe(true);
    expect(validateBorderWidths([0, 0, 1]).ok).toBe(false);
    expect(validateBorderWidths([0, 0, 101, 0]).ok).toBe(false);
    expect(validateStrokeDash([6, 4]).ok).toBe(true);
    expect(validateStrokeDash([6, -1]).ok).toBe(false);
    expect(validateStrokeDash([6]).ok).toBe(false);
    expect(validateStrokeAlign('inside').ok).toBe(true);
    expect(validateStrokeAlign('middle').ok).toBe(false);
    expect(validateBlendMode('multiply').ok).toBe(true);
    expect(validateBlendMode('add').ok).toBe(false);
  });
});
