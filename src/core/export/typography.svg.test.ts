import { describe, expect, it } from 'vitest';
import type { BoardDocument, Element, ElementStyle } from '../model/types';
import type { FontFaceData } from '../text/fonts';
import { backdropCss } from './backdrop-css';
import { renderElementToSvg, renderToSvg } from './svg';

const style: ElementStyle = { fill: 'theme:default', stroke: '#111111', strokeWidth: 1, strokeStyle: 'solid', opacity: 100, cornerRadius: 0 };

const text = (over: Record<string, unknown> = {}): Element =>
  ({
    id: 't', type: 'text', x: 0, y: 0, width: 200, height: 60, rotation: 0, style,
    runs: [{ text: 'Hello world' }], fontFamily: 'Inter', fontSize: 16, align: 'left', ...over,
  }) as Element;

const rect = (id: string, over: Record<string, unknown> = {}, st: Partial<ElementStyle> = {}): Element =>
  ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 100, rotation: 0, style: { ...style, fill: '#ff0000', ...st }, ...over }) as Element;

const doc = (elements: Element[]): BoardDocument => ({ schemaVersion: 3, meta: { id: 'b' }, viewport: { x: 0, y: 0, zoom: 1 }, elements, assets: [], library: [] });

const svgOf = (els: Element[], fontFaces: FontFaceData[] = []): string => {
  const r = renderToSvg(doc(els), els, { fontFaces });
  if (!r.ok) throw new Error('render failed');
  return r.value.svg;
};

describe('typography rendering', () => {
  it('writes a font stack with a sans-serif fallback, never a bare custom family', () => {
    expect(svgOf([text()])).toContain('font-family="&#39;Inter&#39;, sans-serif"');
    expect(svgOf([text({ fontFamily: 'sans-serif' })])).toContain('font-family="sans-serif"');
  });

  it('applies letter spacing, decoration, case and line height', () => {
    const out = svgOf([text({ letterSpacing: 2, textDecoration: 'line-through', textTransform: 'uppercase', lineHeight: 2, runs: [{ text: 'a\nb' }] })]);
    expect(out).toContain('letter-spacing="2"');
    expect(out).toContain('text-decoration="line-through"');
    expect(out).toContain('>A</tspan>');
    const ys = [...out.matchAll(/<text x="[^"]+" y="([^"]+)"/g)].map((m) => Number(m[1]));
    expect(ys[1]! - ys[0]!).toBeCloseTo(32);
  });

  it('renders per-run colors, weights and strikethrough', () => {
    const out = svgOf([text({ runs: [{ text: 'red', color: '#ff0000' }, { text: ' semi', fontWeight: 600 }, { text: ' gone', strike: true, underline: true }] })]);
    expect(out).toContain('<tspan fill="#ff0000">red</tspan>');
    expect(out).toContain('<tspan font-weight="600"> semi</tspan>');
    expect(out).toContain('text-decoration="underline line-through"');
  });

  it('cuts at maxLines with an ellipsis', () => {
    const out = svgOf([text({ textWrap: 'wrap', width: 60, maxLines: 1, runs: [{ text: 'many words that wrap a lot' }] })]);
    expect(out.match(/<text /g)).toHaveLength(1);
    expect(out).toContain('\u2026');
  });

  it('shrinks text to fit its box', () => {
    const out = svgOf([text({ textFit: 'shrink', width: 40, height: 20, fontSize: 40, runs: [{ text: 'Shrink me please' }] })]);
    const size = Number(/font-size="([^"]+)"/.exec(out)![1]);
    expect(size).toBeLessThan(40);
  });

  it('paints gradient text through a definition', () => {
    const g = { type: 'linear', angle: 0, stops: [{ offset: 0, color: '#6366f1' }, { offset: 1, color: '#ec4899' }] };
    const out = svgOf([text({ textGradient: g })]);
    expect(out).toContain('<linearGradient id="grad-t-t"');
    expect(out).toContain('fill="url(#grad-t-t)"');
  });

  it('embeds only the bundled faces the output uses', () => {
    const faces: FontFaceData[] = [
      { family: 'Inter', weight: 400, style: 'normal', mime: 'font/woff2', data: 'AAAA' },
      { family: 'Inter', weight: 700, style: 'normal', mime: 'font/woff2', data: 'BBBB' },
      { family: 'Roboto', weight: 400, style: 'normal', mime: 'font/woff2', data: 'CCCC' },
    ];
    const out = svgOf([text({ runs: [{ text: 'a' }] })], faces);
    expect(out).toContain('base64,AAAA');
    expect(out).not.toContain('base64,BBBB');
    expect(out).not.toContain('base64,CCCC');
    const bold = svgOf([text({ runs: [{ text: 'a', bold: true }] })], faces);
    expect(bold).toContain('base64,BBBB');
    expect(svgOf([rect('r')], faces)).not.toContain('@font-face');
  });
});

describe('blur', () => {
  it('blurs a whole element with a layer blur filter, keeping its blend mode outside', () => {
    const out = svgOf([rect('r', {}, { layerBlur: 8, blendMode: 'multiply' })]);
    expect(out).toContain('<filter id="lblur-r"');
    expect(out).toContain('stdDeviation="4"');
    expect(out).toContain('<g filter="url(#lblur-r)" style="mix-blend-mode:multiply">');
    expect((out.match(/mix-blend-mode/g) ?? []).length).toBe(1);
  });

  it('draws background blur from a blurred copy of what is beneath, clipped to the outline', () => {
    const below = rect('below', { x: 0, y: 0 });
    const far = rect('far', { x: 5000, y: 5000 });
    const glass = rect('glass', { x: 20, y: 20, width: 50, height: 50 }, { fill: '#ffffff80', backgroundBlur: 12, cornerRadius: 10 });
    const out = svgOf([below, far, glass]);
    expect(out).toContain('<clipPath id="bbc-glass">');
    expect(out).toContain('<filter id="bblur-glass"');
    const layer = out.slice(out.indexOf('<g clip-path="url(#bbc-glass)">'));
    // The copy of `below` has no data-id (ids stay unique) and `far` is not copied.
    expect((out.match(/data-id="below"/g) ?? []).length).toBe(1);
    expect(layer.indexOf('fill="#ff0000"')).toBeGreaterThan(0);
    expect(out.indexOf('<g clip-path="url(#bbc-glass)">')).toBeLessThan(out.indexOf('fill="#ffffff80"'));
    expect((out.match(/x="5000"/g) ?? []).length).toBe(1);
  });

  it('counter-rotates the backdrop copy of a rotated element', () => {
    const out = svgOf([rect('below'), rect('glass', { rotation: 30, x: 10, y: 10, width: 40, height: 40 }, { backgroundBlur: 6 })]);
    expect(out).toContain('rotate(-30 30 30)');
  });

  it('leaves background blur to CSS on the canvas', () => {
    const glass = rect('glass', { width: 50, height: 40 }, { backgroundBlur: 12, cornerRadii: [4, 8, 0, 0] });
    expect(renderElementToSvg(glass, doc([rect('below'), glass]))).not.toContain('bblur');
    expect(backdropCss(glass)).toEqual({ backdropFilter: 'blur(12px)', borderRadius: '4px 8px 0px 0px' });
    expect(backdropCss({ ...glass, type: 'ellipse' } as Element)?.borderRadius).toBe('50%');
    expect(backdropCss({ ...glass, type: 'diamond', rotation: 15 } as Element)).toMatchObject({ clipPath: expect.stringContaining('polygon'), transform: 'rotate(15deg)' });
    expect(backdropCss(rect('plain'))).toBeUndefined();
  });
});
