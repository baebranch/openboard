/**
 * Typography fields (letter spacing, line height, paragraph spacing, transform, decoration, max lines,
 * shrink-to-fit, gradient text): limits and validators shared by the element tools, the property panel
 * and the JSON schema, so every surface accepts exactly the same values.
 */
import { validateGradient } from './effects';
import type { Range } from './ranges';
import type { Gradient, TextDecoration, TextFit, TextTransform } from './types';

export const LETTER_SPACING_RANGE: Range = { min: -50, max: 200 };
export const LINE_HEIGHT_RANGE: Range = { min: 0.5, max: 5 };
export const PARAGRAPH_SPACING_RANGE: Range = { min: 0, max: 1000 };
export const MAX_LINES_RANGE: Range = { min: 1, max: 1000 };
export const TEXT_TRANSFORMS: readonly TextTransform[] = ['none', 'uppercase', 'lowercase', 'capitalize'];
export const TEXT_DECORATIONS: readonly TextDecoration[] = ['none', 'underline', 'line-through'];
export const TEXT_FITS: readonly TextFit[] = ['none', 'shrink'];

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const num = (r: Range, path: string) => (v: unknown): Checked<number> =>
  typeof v === 'number' && Number.isFinite(v) && v >= r.min && v <= r.max
    ? { ok: true, value: v }
    : { ok: false, error: `"${path}" must be a number from ${r.min} to ${r.max}` };

const oneOf = <T extends string>(values: readonly T[], path: string) => (v: unknown): Checked<T> =>
  typeof v === 'string' && (values as readonly string[]).includes(v)
    ? { ok: true, value: v as T }
    : { ok: false, error: `"${path}" must be one of: ${values.join(', ')}` };

/** Validators for the typography fields, keyed by property name. */
export const TYPOGRAPHY_VALIDATORS: Readonly<Record<string, (value: unknown) => Checked<unknown>>> = {
  letterSpacing: num(LETTER_SPACING_RANGE, 'letterSpacing'),
  lineHeight: num(LINE_HEIGHT_RANGE, 'lineHeight'),
  paragraphSpacing: num(PARAGRAPH_SPACING_RANGE, 'paragraphSpacing'),
  textTransform: oneOf(TEXT_TRANSFORMS, 'textTransform'),
  textDecoration: oneOf(TEXT_DECORATIONS, 'textDecoration'),
  textFit: oneOf(TEXT_FITS, 'textFit'),
  maxLines: (v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= MAX_LINES_RANGE.min && v <= MAX_LINES_RANGE.max
      ? { ok: true, value: v }
      : { ok: false, error: `"maxLines" must be an integer from ${MAX_LINES_RANGE.min} to ${MAX_LINES_RANGE.max}` },
  textGradient: (v) => validateGradient(v, 'textGradient') as Checked<Gradient>,
};

export const TYPOGRAPHY_FIELDS: readonly string[] = Object.keys(TYPOGRAPHY_VALIDATORS);
