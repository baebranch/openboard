/**
 * SVG building blocks for gradients and shadows. Pure string builders: the caller owns ids (already
 * XML-escaped), collects the returned definitions, and decides where the layers sit. Everything stays
 * inside the SVG (no external references, no foreignObject) so the same output rasterizes for PNG and
 * PDF exactly as it renders on the canvas.
 */
import type { Bounds, Gradient, GradientStop, Shadow } from '../model/types';
import { parseColor } from '../theme';

const num = (n: number): string => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : '0');
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const byte = (n: number): string => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');

/** A color split into an opaque `#rrggbb` and an alpha in 0..1 (SVG paints alpha separately). */
export interface Paint {
  hex: string;
  alpha: number;
}

/** Resolves a literal color and a 0..100 opacity into a paint; an unparseable color is opaque black. */
export function paintOf(color: string, opacityPct = 100): Paint {
  const c = parseColor(color) ?? { r: 0, g: 0, b: 0, a: 1 };
  return { hex: `#${byte(c.r)}${byte(c.g)}${byte(c.b)}`, alpha: clamp01(c.a * (opacityPct / 100)) };
}

const sortedStops = (g: Gradient): GradientStop[] => [...g.stops].sort((a, b) => a.offset - b.offset);

/** Default linear angle: top to bottom, the common direction for UI surfaces. */
export const DEFAULT_LINEAR_ANGLE = 90;

function stopTags(g: Gradient): string {
  return sortedStops(g)
    .map((st) => {
      const p = paintOf(st.color, st.opacity);
      return `<stop offset="${num(clamp01(st.offset))}" stop-color="${p.hex}"${p.alpha < 1 ? ` stop-opacity="${num(p.alpha)}"` : ''}/>`;
    })
    .join('');
}

/**
 * `<linearGradient>` or `<radialGradient>` definition in user space over `box`. Returns undefined for
 * angular gradients, which SVG cannot express as a paint server (see {@link angularFillLayer}).
 * The linear gradient line spans the box along `angle`, so 0 and 100% touch the box corners.
 * The radial gradient is an ellipse that reaches the farthest box side from `center`.
 */
export function gradientDef(g: Gradient, id: string, box: Bounds): string | undefined {
  if (g.type === 'linear') {
    const rad = ((g.angle ?? DEFAULT_LINEAR_ANGLE) * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const half = (Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    return (
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(cx - dx * half)}" y1="${num(cy - dy * half)}" ` +
      `x2="${num(cx + dx * half)}" y2="${num(cy + dy * half)}">${stopTags(g)}</linearGradient>`
    );
  }
  if (g.type === 'radial') {
    const c = g.center ?? { x: 0.5, y: 0.5 };
    const cx = box.x + c.x * box.width;
    const cy = box.y + c.y * box.height;
    const rx = Math.max(Math.max(c.x, 1 - c.x) * box.width, 0.5);
    const ry = Math.max(Math.max(c.y, 1 - c.y) * box.height, 0.5);
    return (
      `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" ` +
      `gradientTransform="translate(${num(cx)} ${num(cy)}) scale(${num(rx)} ${num(ry)})">${stopTags(g)}</radialGradient>`
    );
  }
  return undefined;
}

/** Interpolated paint at position `t` (0..1) along the stops. */
export function gradientColorAt(g: Gradient, t: number): Paint {
  const stops = sortedStops(g).map((st) => ({ offset: st.offset, ...paintOf(st.color, st.opacity) }));
  const first = stops[0];
  if (!first) return { hex: '#000000', alpha: 1 };
  const last = stops[stops.length - 1]!;
  if (t <= first.offset) return { hex: first.hex, alpha: first.alpha };
  if (t >= last.offset) return { hex: last.hex, alpha: last.alpha };
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    if (t > b.offset) continue;
    const k = b.offset === a.offset ? 1 : (t - a.offset) / (b.offset - a.offset);
    const ca = parseColor(a.hex)!;
    const cb = parseColor(b.hex)!;
    const mix = (x: number, y: number): number => x + (y - x) * k;
    return {
      hex: `#${byte(mix(ca.r, cb.r))}${byte(mix(ca.g, cb.g))}${byte(mix(ca.b, cb.b))}`,
      alpha: mix(a.alpha, b.alpha),
    };
  }
  return { hex: last.hex, alpha: last.alpha };
}

const ANGULAR_SEGMENTS = 120;
/** Each wedge overlaps the next by this many degrees so no seam shows between them. */
const ANGULAR_OVERLAP_DEG = 0.6;

/**
 * Angular (conic) gradient as a fan of colored wedges clipped to the element outline. `outlineOpen` is the
 * unterminated outline tag (as built by the renderer); `clipId` is the escaped id for its clipPath.
 * The sweep starts at the top and runs clockwise; `angle` rotates the start.
 */
export function angularFillLayer(g: Gradient, clipId: string, box: Bounds, outlineOpen: string): string {
  const c = g.center ?? { x: 0.5, y: 0.5 };
  const cx = box.x + c.x * box.width;
  const cy = box.y + c.y * box.height;
  const far = Math.max(
    Math.hypot(cx - box.x, cy - box.y),
    Math.hypot(box.x + box.width - cx, cy - box.y),
    Math.hypot(cx - box.x, box.y + box.height - cy),
    Math.hypot(box.x + box.width - cx, box.y + box.height - cy),
  );
  const r = far * 1.02 + 2;
  const start = (g.angle ?? 0) - 90;
  const step = 360 / ANGULAR_SEGMENTS;
  const at = (deg: number): string => {
    const rad = (deg * Math.PI) / 180;
    return `${num(cx + r * Math.cos(rad))} ${num(cy + r * Math.sin(rad))}`;
  };
  let wedges = '';
  for (let i = 0; i < ANGULAR_SEGMENTS; i++) {
    const a0 = start + i * step;
    const a1 = a0 + step + (i < ANGULAR_SEGMENTS - 1 ? ANGULAR_OVERLAP_DEG : 0);
    const p = gradientColorAt(g, (i + 0.5) / ANGULAR_SEGMENTS);
    wedges += `<path d="M ${num(cx)} ${num(cy)} L ${at(a0)} L ${at(a1)} Z" fill="${p.hex}"${p.alpha < 1 ? ` fill-opacity="${num(p.alpha)}"` : ''}/>`;
  }
  return `<clipPath id="${clipId}">${outlineOpen}/></clipPath><g clip-path="url(#${clipId})">${wedges}</g>`;
}

/**
 * `<filter>` for one shadow. It is applied to a solid silhouette of the element:
 * - drop: the silhouette is grown by `spread`, blurred, offset and tinted, and painted beneath the element;
 * - inner: the silhouette is shrunk by `spread`, inverted, blurred, offset, tinted and kept inside the
 *   silhouette, and painted above the fill.
 * `blur` is the CSS blur radius, so the Gaussian deviation is half of it.
 */
export function shadowFilterDef(sh: Shadow, id: string, box: Bounds): string {
  const margin = Math.ceil(sh.blur * 1.5 + Math.abs(sh.spread) + Math.max(Math.abs(sh.x), Math.abs(sh.y))) + 2;
  const region =
    `x="${num(box.x - margin)}" y="${num(box.y - margin)}" width="${num(box.width + 2 * margin)}" height="${num(box.height + 2 * margin)}"`;
  const p = paintOf(sh.color, sh.opacity);
  const inner = sh.type === 'inner';
  // Positive spread grows a drop shadow and shrinks the lit area of an inner shadow.
  const grow = inner ? -sh.spread : sh.spread;
  let src = 'SourceAlpha';
  let steps = '';
  if (grow !== 0) {
    steps += `<feMorphology in="${src}" operator="${grow > 0 ? 'dilate' : 'erode'}" radius="${num(Math.abs(grow))}" result="spread"/>`;
    src = 'spread';
  }
  if (inner) {
    steps += `<feComponentTransfer in="${src}" result="inverted"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>`;
    src = 'inverted';
  }
  if (sh.blur > 0) {
    steps += `<feGaussianBlur in="${src}" stdDeviation="${num(sh.blur / 2)}" result="blurred"/>`;
    src = 'blurred';
  }
  steps += `<feOffset in="${src}" dx="${num(sh.x)}" dy="${num(sh.y)}" result="offset"/>`;
  steps += `<feFlood flood-color="${p.hex}" flood-opacity="${num(p.alpha)}" result="tint"/>`;
  steps += `<feComposite in="tint" in2="offset" operator="in"${inner ? ' result="shade"' : ''}/>`;
  if (inner) steps += '<feComposite in="shade" in2="SourceAlpha" operator="in"/>';
  return `<filter id="${id}" filterUnits="userSpaceOnUse" ${region} color-interpolation-filters="sRGB">${steps}</filter>`;
}

/**
 * `<filter>` that blurs its input by a CSS `blur()` radius (Gaussian deviation = radius / 2) over
 * `region` in user space. Used for layer blur and for the blurred backdrop of background blur.
 */
export function blurFilterDef(id: string, radius: number, region: Bounds): string {
  return (
    `<filter id="${id}" filterUnits="userSpaceOnUse" x="${num(region.x)}" y="${num(region.y)}" ` +
    `width="${num(region.width)}" height="${num(region.height)}" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur stdDeviation="${num(radius / 2)}" edgeMode="duplicate"/></filter>`
  );
}

/** How far an element's shadows can paint outside its box, per side (0 when it has none). */
export function shadowExtent(shadows: readonly Shadow[] | undefined): number {
  let m = 0;
  for (const sh of shadows ?? []) {
    if (sh.type !== 'drop') continue;
    m = Math.max(m, Math.max(Math.abs(sh.x), Math.abs(sh.y)) + sh.blur * 1.5 + Math.max(0, sh.spread));
  }
  return m;
}

/** `box` grown by `m` on every side. */
export function expand(box: Bounds, m: number): Bounds {
  return { x: box.x - m, y: box.y - m, width: box.width + 2 * m, height: box.height + 2 * m };
}

/** Axis-aligned bounds of `box` rotated by `deg` around its center. */
export function rotatedBounds(box: Bounds, deg: number): Bounds {
  if (!deg) return box;
  const rad = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const w = box.width * c + box.height * s;
  const h = box.width * s + box.height * c;
  return { x: box.x + box.width / 2 - w / 2, y: box.y + box.height / 2 - h / 2, width: w, height: h };
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
