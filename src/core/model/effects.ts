/**
 * Visual effect fields (shadows, gradients, per-side borders, stroke alignment, dash, blend mode):
 * limits and the validators shared by the element tools, the property panel and the JSON schema.
 * Every value is validated against exactly these limits on every surface.
 */
import type { BlendMode, Gradient, GradientStop, Shadow } from './types';
import { OPACITY_RANGE, STROKE_WIDTH_RANGE, type Range } from './ranges';

export const GRADIENT_TYPES = ['linear', 'radial', 'angular'] as const;
export const SHADOW_TYPES = ['drop', 'inner'] as const;
export const STROKE_ALIGNS = ['inside', 'center', 'outside'] as const;
export const BLEND_MODES: readonly BlendMode[] = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
];

export const SHADOW_OFFSET_RANGE: Range = { min: -1000, max: 1000 };
export const SHADOW_BLUR_RANGE: Range = { min: 0, max: 500 };
export const SHADOW_SPREAD_RANGE: Range = { min: -500, max: 500 };
export const MAX_SHADOWS = 8;
export const GRADIENT_STOPS: { readonly min: number; readonly max: number } = { min: 2, max: 16 };
export const UNIT_RANGE: Range = { min: 0, max: 1 };
export const DASH_RANGE: Range = { min: 0, max: 1000 };
export const BORDER_WIDTH_RANGE: Range = STROKE_WIDTH_RANGE;
/** Layer and background blur radius (CSS `blur()` radius in canvas units). */
export const BLUR_RANGE: Range = { min: 0, max: 250 };

/**
 * Effect color (shadow color, gradient stop): a hex color (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`) or a
 * `token:<name>` reference to a color token, resolved against the active mode at render time.
 */
export const EFFECT_COLOR_PATTERN = '^(#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|token:[A-Za-z0-9._-]{1,64})$';
const EFFECT_COLOR_RE = new RegExp(EFFECT_COLOR_PATTERN);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const within = (v: number, r: Range): boolean => v >= r.min && v <= r.max;

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function numberIn(v: unknown, r: Range, path: string): string | undefined {
  return isNum(v) && within(v, r) ? undefined : `"${path}" must be a number from ${r.min} to ${r.max}`;
}

function unknownMember(o: Record<string, unknown>, known: readonly string[], path: string): string | undefined {
  const extra = Object.keys(o).find((k) => !known.includes(k));
  return extra === undefined ? undefined : `"${path}.${extra}" is not a known property`;
}

function checkColor(v: unknown, path: string): string | undefined {
  return typeof v === 'string' && EFFECT_COLOR_RE.test(v) ? undefined : `"${path}" must be a hex color such as #1a2b3c or #1a2b3c80, or a color token reference such as token:shadow`;
}

/** `style.shadows`: 0 to MAX_SHADOWS shadows. Returns a normalised copy. */
export function validateShadows(value: unknown, path = 'style.shadows'): Checked<Shadow[]> {
  if (!Array.isArray(value)) return fail(`"${path}" must be an array of shadows`);
  if (value.length > MAX_SHADOWS) return fail(`"${path}" can hold at most ${MAX_SHADOWS} shadows`);
  const out: Shadow[] = [];
  for (let i = 0; i < value.length; i++) {
    const p = `${path}[${i}]`;
    const sh: unknown = value[i];
    if (!isRecord(sh)) return fail(`"${p}" must be an object with type, x, y, blur, spread and color`);
    const bad =
      unknownMember(sh, ['type', 'x', 'y', 'blur', 'spread', 'color', 'opacity'], p) ??
      ((SHADOW_TYPES as readonly unknown[]).includes(sh['type']) ? undefined : `"${p}.type" must be one of: ${SHADOW_TYPES.join(', ')}`) ??
      numberIn(sh['x'], SHADOW_OFFSET_RANGE, `${p}.x`) ??
      numberIn(sh['y'], SHADOW_OFFSET_RANGE, `${p}.y`) ??
      numberIn(sh['blur'], SHADOW_BLUR_RANGE, `${p}.blur`) ??
      numberIn(sh['spread'], SHADOW_SPREAD_RANGE, `${p}.spread`) ??
      checkColor(sh['color'], `${p}.color`) ??
      (sh['opacity'] === undefined ? undefined : numberIn(sh['opacity'], OPACITY_RANGE, `${p}.opacity`));
    if (bad) return fail(bad);
    out.push({
      type: sh['type'] as Shadow['type'],
      x: sh['x'] as number,
      y: sh['y'] as number,
      blur: sh['blur'] as number,
      spread: sh['spread'] as number,
      color: sh['color'] as string,
      ...(sh['opacity'] === undefined ? {} : { opacity: sh['opacity'] as number }),
    });
  }
  return { ok: true, value: out };
}

/** `style.fillGradient` / `style.strokeGradient`: a gradient with 2 to 16 stops. Returns a normalised copy. */
export function validateGradient(value: unknown, path: string): Checked<Gradient> {
  if (!isRecord(value)) return fail(`"${path}" must be an object with type and stops`);
  const bad =
    unknownMember(value, ['type', 'angle', 'center', 'stops'], path) ??
    ((GRADIENT_TYPES as readonly unknown[]).includes(value['type']) ? undefined : `"${path}.type" must be one of: ${GRADIENT_TYPES.join(', ')}`) ??
    (value['angle'] === undefined || isNum(value['angle']) ? undefined : `"${path}.angle" must be a number of degrees`);
  if (bad) return fail(bad);
  let center: Gradient['center'];
  if (value['center'] !== undefined) {
    const c = value['center'];
    if (!isRecord(c)) return fail(`"${path}.center" must be an object with x and y`);
    const cb = unknownMember(c, ['x', 'y'], `${path}.center`) ?? numberIn(c['x'], UNIT_RANGE, `${path}.center.x`) ?? numberIn(c['y'], UNIT_RANGE, `${path}.center.y`);
    if (cb) return fail(cb);
    center = { x: c['x'] as number, y: c['y'] as number };
  }
  const stops = value['stops'];
  if (!Array.isArray(stops) || stops.length < GRADIENT_STOPS.min || stops.length > GRADIENT_STOPS.max) {
    return fail(`"${path}.stops" must be an array of ${GRADIENT_STOPS.min} to ${GRADIENT_STOPS.max} stops`);
  }
  const outStops: GradientStop[] = [];
  for (let i = 0; i < stops.length; i++) {
    const p = `${path}.stops[${i}]`;
    const st: unknown = stops[i];
    if (!isRecord(st)) return fail(`"${p}" must be an object with offset and color`);
    const sb =
      unknownMember(st, ['offset', 'color', 'opacity'], p) ??
      numberIn(st['offset'], UNIT_RANGE, `${p}.offset`) ??
      checkColor(st['color'], `${p}.color`) ??
      (st['opacity'] === undefined ? undefined : numberIn(st['opacity'], OPACITY_RANGE, `${p}.opacity`));
    if (sb) return fail(sb);
    outStops.push({
      offset: st['offset'] as number,
      color: st['color'] as string,
      ...(st['opacity'] === undefined ? {} : { opacity: st['opacity'] as number }),
    });
  }
  return {
    ok: true,
    value: {
      type: value['type'] as Gradient['type'],
      ...(value['angle'] === undefined ? {} : { angle: value['angle'] as number }),
      ...(center ? { center } : {}),
      stops: outStops,
    },
  };
}

/** `style.borderWidths`: four widths in top, right, bottom, left order. */
export function validateBorderWidths(value: unknown, path = 'style.borderWidths'): Checked<[number, number, number, number]> {
  if (!Array.isArray(value) || value.length !== 4) return fail(`"${path}" must be an array of exactly four numbers (top, right, bottom, left)`);
  for (let i = 0; i < 4; i++) {
    const bad = numberIn(value[i], BORDER_WIDTH_RANGE, `${path}[${i}]`);
    if (bad) return fail(bad);
  }
  return { ok: true, value: [value[0], value[1], value[2], value[3]] as [number, number, number, number] };
}

/** `style.strokeDash`: `[dash, gap]` lengths. */
export function validateStrokeDash(value: unknown, path = 'style.strokeDash'): Checked<[number, number]> {
  if (!Array.isArray(value) || value.length !== 2) return fail(`"${path}" must be an array of exactly two numbers (dash, gap)`);
  for (let i = 0; i < 2; i++) {
    const bad = numberIn(value[i], DASH_RANGE, `${path}[${i}]`);
    if (bad) return fail(bad);
  }
  return { ok: true, value: [value[0], value[1]] as [number, number] };
}

/** `style.layerBlur` / `style.backgroundBlur`: a blur radius from 0 to 250. */
export function validateBlur(value: unknown, path: string): Checked<number> {
  const bad = numberIn(value, BLUR_RANGE, path);
  return bad ? fail(bad) : { ok: true, value: value as number };
}

export function validateStrokeAlign(value: unknown, path = 'style.strokeAlign'): Checked<'inside' | 'center' | 'outside'> {
  return (STROKE_ALIGNS as readonly unknown[]).includes(value)
    ? { ok: true, value: value as 'inside' | 'center' | 'outside' }
    : fail(`"${path}" must be one of: ${STROKE_ALIGNS.join(', ')}`);
}

export function validateBlendMode(value: unknown, path = 'style.blendMode'): Checked<BlendMode> {
  return (BLEND_MODES as readonly unknown[]).includes(value)
    ? { ok: true, value: value as BlendMode }
    : fail(`"${path}" must be one of: ${BLEND_MODES.join(', ')}`);
}
