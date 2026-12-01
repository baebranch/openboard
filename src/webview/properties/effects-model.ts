/**
 * Properties_Panel model for visual effects: shadows, fill and stroke gradients, per-side borders and
 * custom dashes. Every edit becomes one `openboard.element.update` (one Undo_History entry) whose value is
 * validated with the same validators the element tools use, so the panel and the tools agree.
 */
import type { Element, Gradient, Shadow } from '../../core/model';
import {
  MAX_SHADOWS,
  validateBorderWidths,
  validateGradient,
  validateShadows,
  validateStrokeDash,
} from '../../core/model/effects';
import { t } from '../i18n/t';
import { buildUpdateOp, type UpdateOp } from './model';

export type EffectCommit = { ok: true; op: UpdateOp } | { ok: false; error: string };

type StyleBag = Partial<Record<'shadows' | 'fillGradient' | 'strokeGradient' | 'borderWidths' | 'strokeDash', unknown>>;
type EffectName = keyof StyleBag | 'textGradient';
const styleOf = (el: Element): StyleBag => el.style as unknown as StyleBag;
/** Effect value of an element: `textGradient` lives on the element, the others in its style. */
const valueOf = (el: Element, name: EffectName): unknown =>
  name === 'textGradient' ? (el as unknown as Record<string, unknown>)['textGradient'] : styleOf(el)[name];

/** The selection's shared value for an effect field, or `mixed` when the selected elements disagree. */
export function sharedStyleValue<T>(elements: readonly Element[], name: EffectName): { mixed: boolean; value?: T } {
  if (elements.length === 0) return { mixed: false };
  const first = valueOf(elements[0]!, name);
  const key = JSON.stringify(first ?? null);
  if (elements.some((e) => JSON.stringify(valueOf(e, name) ?? null) !== key)) return { mixed: true };
  return { mixed: false, value: first as T | undefined };
}

const ids = (elements: readonly Element[]): string[] => elements.map((e) => e.id);

// --- shadows -------------------------------------------------------------------------------------

/** A soft, neutral default that reads well on light and dark surfaces. */
export const DEFAULT_DROP_SHADOW: Shadow = { type: 'drop', x: 0, y: 4, blur: 12, spread: 0, color: '#000000', opacity: 20 };
export const DEFAULT_INNER_SHADOW: Shadow = { type: 'inner', x: 0, y: 2, blur: 4, spread: 0, color: '#000000', opacity: 15 };

/** Sets the whole shadow list (an empty list removes the field). */
export function buildShadowsCommit(elements: readonly Element[], shadows: readonly Shadow[]): EffectCommit {
  if (shadows.length === 0) return { ok: true, op: buildUpdateOp(ids(elements), { shadows: null }) };
  const r = validateShadows(shadows);
  if (!r.ok) return r;
  return { ok: true, op: buildUpdateOp(ids(elements), { shadows: r.value }) };
}

export function buildAddShadow(elements: readonly Element[], current: readonly Shadow[], type: Shadow['type'] = 'drop'): EffectCommit {
  if (current.length >= MAX_SHADOWS) return { ok: false, error: t('At most {0} shadows are allowed', String(MAX_SHADOWS)) };
  return buildShadowsCommit(elements, [...current, type === 'drop' ? DEFAULT_DROP_SHADOW : DEFAULT_INNER_SHADOW]);
}

export function buildRemoveShadow(elements: readonly Element[], current: readonly Shadow[], index: number): EffectCommit {
  return buildShadowsCommit(elements, current.filter((_, i) => i !== index));
}

export type ShadowNumberKey = 'x' | 'y' | 'blur' | 'spread' | 'opacity';

/** Changes one member of one shadow from raw input text (numbers) or a color/type string. */
export function buildShadowEdit(
  elements: readonly Element[],
  current: readonly Shadow[],
  index: number,
  key: ShadowNumberKey | 'color' | 'type',
  raw: string,
): EffectCommit {
  const sh = current[index];
  if (!sh) return { ok: false, error: t('Shadow not found') };
  let value: unknown = raw.trim();
  if (key !== 'color' && key !== 'type') {
    const n = Number(raw.trim());
    if (raw.trim() === '' || !Number.isFinite(n)) return { ok: false, error: t('Shadow {0} must be a number', key) };
    value = n;
  }
  const next = current.map((s, i) => (i === index ? ({ ...s, [key]: value } as Shadow) : s));
  return buildShadowsCommit(elements, next);
}

// --- gradients -----------------------------------------------------------------------------------

export type GradientField = 'fillGradient' | 'strokeGradient' | 'textGradient';

/** Default gradient seeded from a color (top to bottom, the color fading to a lighter tint). */
export function defaultGradient(type: Gradient['type'], from = '#6366f1', to = '#a855f7'): Gradient {
  return type === 'linear'
    ? { type, angle: 90, stops: [{ offset: 0, color: from }, { offset: 1, color: to }] }
    : { type, stops: [{ offset: 0, color: from }, { offset: 1, color: to }] };
}

export function buildGradientCommit(elements: readonly Element[], field: GradientField, gradient: Gradient | null): EffectCommit {
  if (gradient === null) return { ok: true, op: buildUpdateOp(ids(elements), { [field]: null }) };
  const r = validateGradient(gradient, field === 'textGradient' ? field : `style.${field}`);
  if (!r.ok) return r;
  return { ok: true, op: buildUpdateOp(ids(elements), { [field]: r.value }) };
}

/** Switches the gradient type, keeping its stops. */
export function buildGradientType(elements: readonly Element[], field: GradientField, current: Gradient, type: Gradient['type']): EffectCommit {
  const next: Gradient = { type, stops: current.stops, ...(current.center && type !== 'linear' ? { center: current.center } : {}) };
  if (type === 'linear') next.angle = current.angle ?? 90;
  else if (type === 'angular' && current.angle !== undefined) next.angle = current.angle;
  return buildGradientCommit(elements, field, next);
}

export function buildGradientAngle(elements: readonly Element[], field: GradientField, current: Gradient, raw: string): EffectCommit {
  const n = Number(raw.trim());
  if (raw.trim() === '' || !Number.isFinite(n)) return { ok: false, error: t('Angle must be a number') };
  return buildGradientCommit(elements, field, { ...current, angle: n });
}

/** Edits one stop: `color` is a hex color; `offset` is entered as a percentage 0..100. */
export function buildGradientStop(
  elements: readonly Element[],
  field: GradientField,
  current: Gradient,
  index: number,
  key: 'color' | 'offset',
  raw: string,
): EffectCommit {
  const stop = current.stops[index];
  if (!stop) return { ok: false, error: t('Gradient stop not found') };
  let next = stop;
  if (key === 'color') next = { ...stop, color: raw.trim() };
  else {
    const n = Number(raw.trim());
    if (raw.trim() === '' || !Number.isFinite(n) || n < 0 || n > 100) return { ok: false, error: t('Stop position must be 0 to 100') };
    next = { ...stop, offset: n / 100 };
  }
  return buildGradientCommit(elements, field, { ...current, stops: current.stops.map((s, i) => (i === index ? next : s)) });
}

/** Adds a stop halfway between the last two stops, or removes one (at least two remain). */
export function buildGradientStops(elements: readonly Element[], field: GradientField, current: Gradient, action: { add: true } | { remove: number }): EffectCommit {
  if ('add' in action) {
    const sorted = [...current.stops].sort((a, b) => a.offset - b.offset);
    const a = sorted[sorted.length - 2]!;
    const b = sorted[sorted.length - 1]!;
    return buildGradientCommit(elements, field, { ...current, stops: [...current.stops, { offset: (a.offset + b.offset) / 2, color: b.color }] });
  }
  if (current.stops.length <= 2) return { ok: false, error: t('A gradient needs at least two stops') };
  return buildGradientCommit(elements, field, { ...current, stops: current.stops.filter((_, i) => i !== action.remove) });
}

// --- per-side borders and dashes -----------------------------------------------------------------

export const SIDE_LABELS = (): readonly string[] => [t('Top'), t('Right'), t('Bottom'), t('Left')];

/** Commits one side of `borderWidths`, seeding the other sides from `strokeWidth` when the field is absent. */
export function buildBorderSide(elements: readonly Element[], side: 0 | 1 | 2 | 3, raw: string): EffectCommit {
  const n = Number(raw.trim());
  if (raw.trim() === '' || !Number.isFinite(n)) return { ok: false, error: t('Border width must be a number') };
  const next = elements.map((el) => {
    const cur = (styleOf(el).borderWidths as number[] | undefined) ?? [el.style.strokeWidth, el.style.strokeWidth, el.style.strokeWidth, el.style.strokeWidth];
    const arr = [...cur];
    arr[side] = n;
    return arr;
  });
  const key = JSON.stringify(next[0]);
  if (next.some((a) => JSON.stringify(a) !== key)) {
    return { ok: false, error: t('Selected elements have different borders; select them one at a time to edit a single side') };
  }
  const r = validateBorderWidths(next[0]);
  if (!r.ok) return r;
  return { ok: true, op: buildUpdateOp(ids(elements), { borderWidths: r.value }) };
}

export function buildClearBorders(elements: readonly Element[]): EffectCommit {
  return { ok: true, op: buildUpdateOp(ids(elements), { borderWidths: null }) };
}

/** Parses "dash gap" (space or comma separated); empty text removes the custom dash. */
export function buildDashCommit(elements: readonly Element[], raw: string): EffectCommit {
  const text = raw.trim();
  if (text === '') return { ok: true, op: buildUpdateOp(ids(elements), { strokeDash: null }) };
  const parts = text.split(/[\s,]+/).map(Number);
  const r = validateStrokeDash(parts);
  if (!r.ok) return { ok: false, error: t('Dash must be two numbers: dash and gap, for example 6 4') };
  return { ok: true, op: buildUpdateOp(ids(elements), { strokeDash: r.value }) };
}

export function dashText(elements: readonly Element[]): { mixed: boolean; text: string } {
  const s = sharedStyleValue<[number, number]>(elements, 'strokeDash');
  return { mixed: s.mixed, text: s.value ? `${s.value[0]} ${s.value[1]}` : '' };
}
