import { describe, expect, it } from 'vitest';
import type { BoardDocument, Element, ElementStyle } from '../model/types';
import { gradientColorAt, gradientDef, paintOf, shadowFilterDef } from './effects';
import { renderElementToSvg, renderToSvg } from './svg';

const baseStyle: ElementStyle = {
  fill: '#ffffff',
  stroke: '#112233',
  strokeWidth: 2,
  strokeStyle: 'solid',
  opacity: 100,
  cornerRadius: 8,
};

const rect = (style: Partial<ElementStyle> = {}, over: Partial<Element> = {}): Element =>
  ({ id: 'r1', type: 'rectangle', x: 10, y: 20, width: 100, height: 60, rotation: 0, style: { ...baseStyle, ...style }, ...over }) as Element;

const doc = (elements: Element[]): BoardDocument => ({
  schemaVersion: 3,
  meta: { id: 'b' },
  viewport: { x: 0, y: 0, zoom: 1 },
  elements,
  assets: [],
  library: [],
});

const svgOf = (el: Element): string => {
  const r = renderToSvg(doc([el]), [el]);
  if (!r.ok) throw new Error('render failed');
  return r.value.svg;
};

const drop = { type: 'drop' as const, x: 0, y: 4, blur: 12, spread: 2, color: '#000000', opacity: 25 };
const inner = { type: 'inner' as const, x: 0, y: 1, blur: 2, spread: 0, color: '#ffffff', opacity: 50 };
const linear = { type: 'linear' as const, angle: 0, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff', opacity: 50 }] };

describe('effect builders', () => {
  it('splits colors into opaque hex and alpha', () => {
    expect(paintOf('#ff000080')).toEqual({ hex: '#ff0000', alpha: 128 / 255 });
    expect(paintOf('#fff', 50)).toEqual({ hex: '#ffffff', alpha: 0.5 });
  });

  it('builds a linear gradient across the box along the angle', () => {
    const d = gradientDef(linear, 'g', { x: 0, y: 0, width: 100, height: 50 })!;
    expect(d).toContain('<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="25" x2="100" y2="25">');
    expect(d).toContain('<stop offset="1" stop-color="#0000ff" stop-opacity="0.5"/>');
    const down = gradientDef({ ...linear, angle: 90 }, 'g', { x: 0, y: 0, width: 100, height: 50 })!;
    expect(down).toContain('x1="50" y1="0" x2="50" y2="50"');
  });

  it('builds a radial gradient reaching the farthest side', () => {
    const d = gradientDef({ type: 'radial', stops: linear.stops }, 'g', { x: 0, y: 0, width: 100, height: 50 })!;
    expect(d).toContain('gradientTransform="translate(50 25) scale(50 25)"');
  });

  it('has no paint server for angular gradients and interpolates colors', () => {
    expect(gradientDef({ type: 'angular', stops: linear.stops }, 'g', { x: 0, y: 0, width: 1, height: 1 })).toBeUndefined();
    expect(gradientColorAt(linear, 0.5).hex).toBe('#800080');
    expect(gradientColorAt(linear, 0.5).alpha).toBeCloseTo(0.75);
  });

  it('builds drop and inner shadow filters', () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    const d = shadowFilterDef(drop, 'f', box);
    expect(d).toContain('operator="dilate" radius="2"');
    expect(d).toContain('stdDeviation="6"');
    expect(d).toContain('dx="0" dy="4"');
    expect(d).toContain('flood-opacity="0.25"');
    const i = shadowFilterDef(inner, 'f', box);
    expect(i).toContain('tableValues="1 0"');
    expect(i).toContain('in2="SourceAlpha" operator="in"');
  });
});

describe('renderToSvg with effects', () => {
  it('renders an element without effects exactly as before (no extra markup)', () => {
    const out = svgOf(rect());
    expect(out).not.toMatch(/filter|Gradient|mask|mix-blend/);
    expect(out).toContain('<rect x="10" y="20" width="100" height="60" rx="8" ry="8" fill="#ffffff" stroke="#112233" stroke-width="2"/>');
  });

  it('paints drop shadows beneath and inner shadows above the fill, with filters in defs', () => {
    const out = svgOf(rect({ shadows: [drop, inner] }));
    const defs = out.slice(out.indexOf('<defs>'), out.indexOf('</defs>'));
    expect(defs).toContain('<filter id="shd-r1-0"');
    expect(defs).toContain('<filter id="shd-r1-1"');
    const iDrop = out.indexOf('filter="url(#shd-r1-0)"');
    const iFill = out.indexOf('rx="8" ry="8" fill="#ffffff"');
    const iInner = out.indexOf('filter="url(#shd-r1-1)"');
    expect(iDrop).toBeGreaterThan(0);
    expect(iDrop).toBeLessThan(iFill);
    expect(iInner).toBeGreaterThan(iFill);
  });

  it('paints the first drop shadow closest to the element', () => {
    const out = svgOf(rect({ shadows: [drop, { ...drop, y: 20 }] }));
    expect(out.indexOf('url(#shd-r1-1)')).toBeLessThan(out.indexOf('url(#shd-r1-0)'));
  });

  it('shadows follow per-corner radii', () => {
    const out = svgOf(rect({ cornerRadii: [16, 0, 0, 0], shadows: [drop] }));
    const layer = out.slice(out.indexOf('<g filter='), out.indexOf('</g>', out.indexOf('<g filter=')));
    expect(layer).toContain('A 16 16');
  });

  it('uses linear and radial fill gradients as the fill paint', () => {
    const out = svgOf(rect({ fillGradient: linear }));
    expect(out).toContain('<linearGradient id="grad-r1-f"');
    expect(out).toContain('fill="url(#grad-r1-f)"');
    const radial = svgOf(rect({ fillGradient: { type: 'radial', stops: linear.stops } }, { type: 'ellipse' } as Partial<Element>));
    expect(radial).toContain('<radialGradient id="grad-r1-f"');
    expect(radial).toMatch(/<ellipse [^>]*fill="url\(#grad-r1-f\)"/);
  });

  it('draws angular fill gradients as clipped wedges over the fill', () => {
    const out = svgOf(rect({ fillGradient: { type: 'angular', stops: linear.stops } }));
    expect(out).toContain('<clipPath id="ang-r1">');
    expect(out.match(/<path d="M 60 50 L /g)?.length).toBe(120);
  });

  it('uses stroke gradients for the stroke paint, including lines', () => {
    expect(svgOf(rect({ strokeGradient: linear }))).toContain('stroke="url(#grad-r1-s)"');
    const line = svgOf(rect({ strokeGradient: linear }, { type: 'line' } as Partial<Element>));
    expect(line).toContain('stroke="url(#grad-r1-s)"');
  });

  it('draws inside strokes clipped to the outline at double width', () => {
    const out = svgOf(rect({ strokeAlign: 'inside' }));
    expect(out).toContain('<clipPath id="sa-r1">');
    expect(out).toContain('stroke-width="4"');
    // The base shape no longer strokes.
    expect(out).toContain('fill="#ffffff" stroke="none"');
  });

  it('draws outside strokes masked outside the outline', () => {
    const out = svgOf(rect({ strokeAlign: 'outside' }));
    expect(out).toContain('<mask id="sa-r1"');
    expect(out).toContain('mask="url(#sa-r1)"');
  });

  it('draws per-side borders as an even-odd ring in the stroke color', () => {
    const out = svgOf(rect({ borderWidths: [0, 0, 2, 0], cornerRadius: 0 }));
    expect(out).toContain('fill-rule="evenodd" fill="#112233"');
    // Outer box 10,20 100x60; inner box shrinks only at the bottom.
    expect(out).toContain('M 10 20 L 110 20');
    expect(out).toContain('L 110 78');
  });

  it('honours custom dashes', () => {
    expect(svgOf(rect({ strokeDash: [6, 3] }))).toContain('stroke-dasharray="6 3"');
    expect(svgOf(rect({ strokeDash: [6, 3], strokeStyle: 'dotted' }))).not.toContain('stroke-linecap');
  });

  it('applies blend modes on the element group', () => {
    expect(svgOf(rect({ blendMode: 'multiply' }))).toContain('style="mix-blend-mode:multiply"');
    expect(svgOf(rect({ blendMode: 'normal' }))).not.toContain('mix-blend-mode');
  });

  it('emits effect definitions in the per-element canvas fragment', () => {
    const el = rect({ shadows: [drop], fillGradient: linear });
    const out = renderElementToSvg(el, doc([el]));
    expect(out).toContain('<filter id="shd-r1-0"');
    expect(out).toContain('<linearGradient id="grad-r1-f"');
  });

  it('escapes element ids used in effect ids', () => {
    const out = svgOf(rect({ shadows: [drop] }, { id: 'a"b' }));
    expect(out).toContain('id="shd-a&quot;b-0"');
  });
});
