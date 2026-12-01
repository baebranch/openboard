/**
 * Named styles and number-token bindings.
 *
 * - A style (`BoardDocument.styles`) is a named set of properties: text (typography), effect (shadows and
 *   blur) or color (a fill/stroke/text color and an optional gradient). Elements link styles through
 *   `styleRefs`; while linked, the style's properties are written onto the element.
 * - A binding (`element.bindings`) ties a numeric property such as `cornerRadius` or `fontSize` to a
 *   number Token; the token's value (clamped to the property's range) is written onto the element.
 *
 * Both are applied by `stylePass`, the first step of the Derived_Geometry_Pass, so the renderer, layout,
 * panel and exports keep reading plain values, and every edit (including token.update or style.update)
 * re-applies them in the same undo step.
 */
import { validateBlur, validateGradient, validateShadows } from '../model/effects';
import { FONT_SIZE_RANGE, OPACITY_RANGE, STROKE_WIDTH_RANGE, type Range } from '../model/ranges';
import { BLUR_RANGE } from '../model/effects';
import { LETTER_SPACING_RANGE, LINE_HEIGHT_RANGE, PARAGRAPH_SPACING_RANGE, TYPOGRAPHY_VALIDATORS } from '../model/typography';
import type { BoardDocument, Element, ElementId, StyleDef, StyleKind, StyleRefs } from '../model/types';
import { tokenRefName } from '../tokens/validate';

export const STYLE_KINDS: readonly StyleKind[] = ['text', 'effect', 'color'];
export const STYLE_SLOTS = ['text', 'effect', 'fill', 'stroke', 'textColor'] as const;
export type StyleSlot = (typeof STYLE_SLOTS)[number];
export const MAX_STYLES = 500;
export const STYLE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,99}$/;

/** Style kind each slot links to. */
export const SLOT_KIND: Readonly<Record<StyleSlot, StyleKind>> = {
  text: 'text',
  effect: 'effect',
  fill: 'color',
  stroke: 'color',
  textColor: 'color',
};

/** Properties each style kind may set. */
export const STYLE_PROPS: Readonly<Record<StyleKind, readonly string[]>> = {
  text: ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paragraphSpacing', 'textTransform', 'textDecoration'],
  effect: ['shadows', 'layerBlur', 'backgroundBlur'],
  color: ['color', 'gradient'],
};

const TEXT_TYPES = new Set(['text', 'sticky', 'flowNode']);
const SURFACE_TYPES = new Set(['rectangle', 'ellipse', 'diamond', 'frame', 'sticky', 'flowNode']);
const STROKE_GRADIENT_TYPES = new Set([...SURFACE_TYPES, 'line', 'arrow']);

/** Element types a slot applies to. */
export function slotAppliesTo(slot: StyleSlot, type: string): boolean {
  switch (slot) {
    case 'text':
    case 'textColor':
      return TEXT_TYPES.has(type);
    case 'effect':
    case 'fill':
      return SURFACE_TYPES.has(type);
    case 'stroke':
      return type !== 'image';
  }
}

/** Numeric properties that can be bound to a number Token, with the clamp range and where they live. */
export const BINDABLE: Readonly<Record<string, { range: Range; style: boolean; text?: boolean; integer?: boolean }>> = {
  cornerRadius: { range: { min: 0, max: 10_000 }, style: true },
  strokeWidth: { range: STROKE_WIDTH_RANGE, style: true },
  opacity: { range: OPACITY_RANGE, style: true },
  layerBlur: { range: BLUR_RANGE, style: true },
  backgroundBlur: { range: BLUR_RANGE, style: true },
  fontSize: { range: FONT_SIZE_RANGE, style: false, text: true },
  letterSpacing: { range: LETTER_SPACING_RANGE, style: false, text: true },
  lineHeight: { range: LINE_HEIGHT_RANGE, style: false, text: true },
  paragraphSpacing: { range: PARAGRAPH_SPACING_RANGE, style: false, text: true },
  maxLines: { range: { min: 1, max: 1000 }, style: false, text: true, integer: true },
};

export function bindableOn(prop: string, type: string): boolean {
  const b = BINDABLE[prop];
  if (!b) return false;
  if (b.text) return TEXT_TYPES.has(type);
  if (prop === 'layerBlur') return true;
  if (prop === 'backgroundBlur') return SURFACE_TYPES.has(type);
  return true;
}

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const COLOR_RE = /^(?:theme:default|#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|token:[A-Za-z0-9._-]{1,64})$/;
const TOKEN_RE = /^token:[A-Za-z0-9._-]{1,64}$/;

/** Validates a style's properties for its kind. Returns a normalised copy. */
export function validateStyleProps(kind: StyleKind, props: unknown): Checked<Record<string, unknown>> {
  if (typeof props !== 'object' || props === null || Array.isArray(props)) return { ok: false, error: '"props" must be an object' };
  const allowed = STYLE_PROPS[kind];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props as Record<string, unknown>)) {
    if (!allowed.includes(k)) return { ok: false, error: `"props.${k}" is not a ${kind} style property (allowed: ${allowed.join(', ')})` };
    let r: Checked<unknown>;
    switch (k) {
      case 'fontFamily':
        r = typeof v === 'string' && v.trim() !== '' && v.length <= 200 ? { ok: true, value: v } : { ok: false, error: '"props.fontFamily" must be 1 to 200 characters' };
        break;
      case 'fontSize':
        r = typeof v === 'number' && v >= FONT_SIZE_RANGE.min && v <= FONT_SIZE_RANGE.max
          ? { ok: true, value: v }
          : { ok: false, error: `"props.fontSize" must be a number from ${FONT_SIZE_RANGE.min} to ${FONT_SIZE_RANGE.max}` };
        break;
      case 'fontWeight':
        r = typeof v === 'number' && Number.isInteger(v) && v >= 100 && v <= 900 && v % 100 === 0
          ? { ok: true, value: v }
          : { ok: false, error: '"props.fontWeight" must be an integer from 100 to 900 in steps of 100' };
        break;
      case 'shadows':
        r = validateShadows(v, 'props.shadows');
        break;
      case 'layerBlur':
      case 'backgroundBlur':
        r = validateBlur(v, `props.${k}`);
        break;
      case 'color':
        r = typeof v === 'string' && COLOR_RE.test(v) ? { ok: true, value: v } : { ok: false, error: '"props.color" must be "theme:default", a hex color or a token reference' };
        break;
      case 'gradient':
        r = validateGradient(v, 'props.gradient');
        break;
      default: {
        const fn = TYPOGRAPHY_VALIDATORS[k];
        r = fn ? fn(v) : { ok: false, error: `"props.${k}" is not supported` };
        if (!r.ok) r = { ok: false, error: r.error.replace(`"${k}"`, `"props.${k}"`) };
      }
    }
    if (!r.ok) return r;
    out[k] = r.value;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: '"props" must set at least one property' };
  return { ok: true, value: out };
}

/** Validates `styleRefs` against the board's styles and the element type. */
export function validateStyleRefs(value: unknown, type: string, styles: readonly StyleDef[], where: string): Checked<StyleRefs> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, error: `${where}: "styleRefs" must be an object of slot -> style name` };
  const out: StyleRefs = {};
  for (const [slot, name] of Object.entries(value as Record<string, unknown>)) {
    if (!(STYLE_SLOTS as readonly string[]).includes(slot)) return { ok: false, error: `${where}: "styleRefs.${slot}" is not a slot (${STYLE_SLOTS.join(', ')})` };
    const s = slot as StyleSlot;
    if (name === null) continue;
    if (typeof name !== 'string') return { ok: false, error: `${where}: "styleRefs.${slot}" must be a style name` };
    if (!slotAppliesTo(s, type)) return { ok: false, error: `${where}: "styleRefs.${slot}" does not apply to ${type}` };
    const def = styles.find((d) => d.name === name && d.kind === SLOT_KIND[s]);
    if (!def) return { ok: false, error: `${where}: no ${SLOT_KIND[s]} style named "${name}" (create it with style.create)` };
    out[s] = name;
  }
  return { ok: true, value: out };
}

/** Validates `bindings` (property -> `token:<name>` of a number token). A null value removes a binding. */
export function validateBindings(value: unknown, type: string, numbers: Record<string, number> | undefined, where: string): Checked<Record<string, string | null>> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, error: `${where}: "bindings" must be an object of property -> "token:<name>"` };
  const out: Record<string, string | null> = {};
  for (const [prop, ref] of Object.entries(value as Record<string, unknown>)) {
    if (!BINDABLE[prop]) return { ok: false, error: `${where}: "bindings.${prop}" cannot be bound (bindable: ${Object.keys(BINDABLE).join(', ')})` };
    if (!bindableOn(prop, type)) return { ok: false, error: `${where}: "bindings.${prop}" does not apply to ${type}` };
    if (ref === null) {
      out[prop] = null;
      continue;
    }
    if (typeof ref !== 'string' || !TOKEN_RE.test(ref)) return { ok: false, error: `${where}: "bindings.${prop}" must be "token:<name>"` };
    const name = tokenRefName(ref)!;
    if (!numbers || typeof numbers[name] !== 'number') return { ok: false, error: `${where}: "bindings.${prop}" references "${name}", which is not a numbers token` };
    out[prop] = ref;
  }
  return { ok: true, value: out };
}

// --- the pass --------------------------------------------------------------------------------------

type Rec = Record<string, unknown>;

function clamp(v: number, r: Range): number {
  return Math.min(r.max, Math.max(r.min, v));
}

function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Properties a slot's style writes onto an element (top-level and style-bag keys). */
function slotWrites(slot: StyleSlot, def: StyleDef, type: string): { top: Rec; style: Rec } {
  const top: Rec = {};
  const style: Rec = {};
  const p = def.props;
  switch (slot) {
    case 'text':
      for (const k of STYLE_PROPS.text) if (p[k] !== undefined) top[k] = p[k];
      break;
    case 'effect':
      for (const k of STYLE_PROPS.effect) {
        if (p[k] === undefined) continue;
        if (k === 'backgroundBlur' && !SURFACE_TYPES.has(type)) continue;
        if (k === 'shadows' && !SURFACE_TYPES.has(type)) continue;
        style[k] = p[k];
      }
      break;
    case 'fill':
      if (p['color'] !== undefined) style['fill'] = p['color'];
      if (p['gradient'] !== undefined) style['fillGradient'] = p['gradient'];
      break;
    case 'stroke':
      if (p['color'] !== undefined) style['stroke'] = p['color'];
      if (p['gradient'] !== undefined && STROKE_GRADIENT_TYPES.has(type)) style['strokeGradient'] = p['gradient'];
      break;
    case 'textColor':
      if (p['color'] !== undefined) top['textColor'] = p['color'];
      if (p['gradient'] !== undefined) top['textGradient'] = p['gradient'];
      break;
  }
  return { top, style };
}

/** Properties a linked style owns on an element (an update to one of them unlinks the style). */
export function ownedProperties(el: Element, styles: readonly StyleDef[]): Map<string, StyleSlot> {
  const owned = new Map<string, StyleSlot>();
  for (const slot of STYLE_SLOTS) {
    const name = el.styleRefs?.[slot];
    if (name === undefined) continue;
    const def = styles.find((d) => d.name === name && d.kind === SLOT_KIND[slot]);
    if (!def) continue;
    const w = slotWrites(slot, def, el.type);
    for (const k of [...Object.keys(w.top), ...Object.keys(w.style)]) owned.set(k, slot);
  }
  return owned;
}

const validity = new WeakMap<StyleDef, boolean>();

/** True when a style's props pass validation (memoised per object; a board file may be hand-edited). */
function styleIsValid(def: StyleDef): boolean {
  let ok = validity.get(def);
  if (ok === undefined) {
    ok = STYLE_KINDS.includes(def.kind) && validateStyleProps(def.kind, def.props).ok;
    validity.set(def, ok);
  }
  return ok;
}

/** Applies styles and bindings to one element; returns the same object when nothing changes. */
export function applyStylesAndBindings(el: Element, styles: readonly StyleDef[], numbers: Record<string, number> | undefined): Element {
  let top: Rec | undefined;
  let style: Rec | undefined;
  const setTop = (k: string, v: unknown): void => {
    if (same((el as unknown as Rec)[k], v)) return;
    top ??= {};
    top[k] = v;
  };
  const setStyle = (k: string, v: unknown): void => {
    if (same((el.style as unknown as Rec)[k], v)) return;
    style ??= {};
    style[k] = v;
  };
  for (const slot of STYLE_SLOTS) {
    const name = el.styleRefs?.[slot];
    if (name === undefined) continue;
    const def = styles.find((d) => d.name === name && d.kind === SLOT_KIND[slot]);
    if (!def || !styleIsValid(def)) continue; // A dangling link (or a hand-edited bad style) keeps the element's own values.
    const w = slotWrites(slot, def, el.type);
    for (const [k, v] of Object.entries(w.top)) setTop(k, v);
    for (const [k, v] of Object.entries(w.style)) setStyle(k, v);
  }
  for (const [prop, ref] of Object.entries(el.bindings ?? {})) {
    const b = BINDABLE[prop];
    const name = typeof ref === 'string' ? tokenRefName(ref) : undefined;
    const raw = name !== undefined ? numbers?.[name] : undefined;
    if (!b || typeof raw !== 'number' || !Number.isFinite(raw)) continue; // Missing token: keep the current value.
    let v = clamp(raw, b.range);
    if (b.integer) v = Math.round(v);
    if (prop === 'cornerRadius') v = Math.min(v, Math.min(el.width, el.height) / 2);
    if (b.style) setStyle(prop, v);
    else if (bindableOn(prop, el.type)) setTop(prop, v);
  }
  if (!top && !style) return el;
  return { ...el, ...(top ?? {}), ...(style ? { style: { ...el.style, ...style } } : {}) } as Element;
}

/** True when any element links a style or binds a property. */
export function usesStylesOrBindings(doc: Pick<BoardDocument, 'elements'>): boolean {
  return doc.elements.some((e) => e.styleRefs !== undefined || e.bindings !== undefined);
}

/** The style pass (first step of the Derived_Geometry_Pass). Same `doc` when nothing changes. */
export function stylePass(doc: BoardDocument): { doc: BoardDocument; changedIds: ElementId[] } {
  if (!usesStylesOrBindings(doc)) return { doc, changedIds: [] };
  const styles = doc.styles ?? [];
  const numbers = doc.tokens?.numbers;
  const changed: ElementId[] = [];
  let elements: Element[] | undefined;
  doc.elements.forEach((el, i) => {
    const next = applyStylesAndBindings(el, styles, numbers);
    if (next !== el) {
      elements ??= doc.elements.slice();
      elements[i] = next;
      changed.push(el.id);
    }
  });
  return elements ? { doc: { ...doc, elements }, changedIds: changed } : { doc, changedIds: [] };
}
