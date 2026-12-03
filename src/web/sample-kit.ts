/**
 * Helpers shared by the demo's sample boards. A sample is a list of the same tool calls an agent makes
 * (`openboard.element.create`, `openboard.ui.create`, ...), so each one also shows what the tools can do.
 */
import { UI_TOKENS } from '../core/ui/components';

export type Invoke = (tool: string, input: Record<string, unknown>) => Promise<unknown>;
/** One element for `openboard.element.create`: flat style properties, as the agent tools take them. */
export type El = Record<string, unknown>;

export interface Pad {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** CSS-style padding: (all), (vertical, horizontal) or (top, right, bottom, left). */
export function pad(a: number, b: number = a, c: number = a, d: number = b): Pad {
  return { top: a, right: b, bottom: c, left: d };
}

export type Align = 'start' | 'center' | 'end';

/** A complete `layout` (the tool rejects partial ones). */
export function stack(
  direction: 'horizontal' | 'vertical',
  gap: number,
  padding: Pad,
  mainAlign: Align | 'spaceBetween' = 'start',
  crossAlign: Align = 'start',
): Record<string, unknown> {
  return { direction, gap, padding, mainAlign, crossAlign };
}

export const FIXED = { width: 'fixed', height: 'fixed' } as const;
export const HUG = { width: 'hug', height: 'hug' } as const;
export const FILL_HUG = { width: 'fill', height: 'hug' } as const;
export const FIXED_HUG = { width: 'fixed', height: 'hug' } as const;

/** The theme tokens `ui.create` would seed, created up front so hand-built elements can reference them. */
export async function seedTheme(invoke: Invoke): Promise<void> {
  for (const category of ['colors', 'fonts', 'numbers'] as const) {
    for (const [name, value] of Object.entries(UI_TOKENS[category])) {
      await invoke('openboard.token.create', { category, name, value });
    }
  }
}

interface TextOptions {
  size: number;
  weight?: number;
  /** A color or `token:<name>`. */
  color?: string;
  /** Takes the parent's full width (wraps). Default: hugs its text. */
  fill?: boolean;
  align?: 'left' | 'center' | 'right';
  font?: string;
  letterSpacing?: number;
  lineHeight?: number;
  transform?: 'uppercase' | 'capitalize';
  gradient?: Record<string, unknown>;
  opacity?: number;
  maxLines?: number;
  /** Place at fixed coordinates instead of in a stack. */
  box?: { x: number; y: number; width: number; height: number };
  rotation?: number;
}

/** A text element in a stack (hugging or filling) or, with `box`, at fixed coordinates. */
export function text(id: string, parentId: string, value: string, o: TextOptions): El {
  return {
    id,
    type: 'text',
    parentId,
    text: value,
    fontFamily: o.font ?? 'token:font-ui',
    fontSize: o.size,
    fontWeight: o.weight ?? 400,
    textColor: o.color ?? 'token:text-primary',
    align: o.align ?? 'left',
    lineHeight: o.lineHeight ?? 1.3,
    ...(o.letterSpacing !== undefined ? { letterSpacing: o.letterSpacing } : {}),
    ...(o.transform ? { textTransform: o.transform } : {}),
    ...(o.gradient ? { textGradient: o.gradient } : {}),
    ...(o.opacity !== undefined ? { opacity: o.opacity } : {}),
    ...(o.maxLines !== undefined ? { maxLines: o.maxLines } : {}),
    ...(o.rotation ? { rotation: o.rotation } : {}),
    ...(o.box
      ? { ...o.box, textWrap: 'wrap', sizing: FIXED }
      : { sizing: o.fill ? FILL_HUG : HUG, ...(o.fill ? { textWrap: 'wrap' } : {}) }),
  };
}

/** A frame without fill or stroke, used to group and arrange children. */
export function group(id: string, parentId: string | undefined, name: string, layout: Record<string, unknown>, extra: El = {}): El {
  return {
    id,
    type: 'frame',
    name,
    ...(parentId ? { parentId } : {}),
    fill: '#00000000',
    strokeWidth: 0,
    layout,
    sizing: FILL_HUG,
    ...extra,
  };
}

/** An icon glyph from the built-in set. */
export function icon(id: string, parentId: string, name: string, size: number, color: string, extra: El = {}): El {
  return { id, type: 'icon', parentId, name, width: size, height: size, stroke: color, strokeWidth: 2, ...extra };
}

export const drop = (y: number, blur: number, spread: number, opacity: number, color = 'token:shadow'): Record<string, unknown> => ({
  type: 'drop',
  x: 0,
  y,
  blur,
  spread,
  color,
  opacity,
});

export const linear = (angle: number, ...colors: string[]): Record<string, unknown> => ({
  type: 'linear',
  angle,
  stops: colors.map((color, i) => ({ offset: colors.length === 1 ? 0 : i / (colors.length - 1), color })),
});
