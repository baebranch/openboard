/**
 * Text_Measurer: pure, deterministic text measuring and wrapping on top of `layoutText`.
 * Bundled fonts (Inter, Roboto, Open Sans, Poppins) and fonts registered with a board measure with
 * their real advance widths; other families use a synthetic glyph table (`approximate: true`).
 */
import type { TextTransform } from '../model/types';
import type { RegisteredFontInfo } from './fonts';
import { layoutText } from './layout';

export interface MeasureInput {
  text: string;
  /** Family; bundled and registered families measure with real metrics. */
  fontFamily: string;
  fontSize: number;
  /** Default 400. */
  fontWeight?: number;
  /** Infinity when no wrapping is wanted. */
  availableWidth: number;
  /** Extra space after every character, in canvas units. Default 0. */
  letterSpacing?: number;
  /** Line height multiplier. Default 1.2. */
  lineHeight?: number;
  /** Extra space after each paragraph. Default 0. */
  paragraphSpacing?: number;
  textTransform?: TextTransform;
  /** Keep at most this many lines; the last one ends with an ellipsis when cut. */
  maxLines?: number;
  /** Fonts registered with the board (for their stored metrics). */
  registeredFonts?: readonly RegisteredFontInfo[];
}

export interface MeasureResult {
  lines: string[];
  widestLine: number;
  height: number;
  /** True when `maxLines` cut the text. */
  truncated: boolean;
  /** True when the family has no real metrics and the synthetic table was used. */
  approximate: boolean;
}

export type MeasureOutcome = { ok: true; value: MeasureResult } | { ok: false; error: string };

export function measure(input: MeasureInput): MeasureOutcome {
  const { fontSize, availableWidth } = input;
  if (typeof fontSize !== 'number' || !Number.isFinite(fontSize) || fontSize <= 0) {
    return { ok: false, error: 'fontSize must be a finite number greater than 0' };
  }
  if (typeof availableWidth !== 'number' || Number.isNaN(availableWidth) || availableWidth === -Infinity) {
    return { ok: false, error: 'availableWidth must be finite or Infinity' };
  }
  const out = layoutText({
    runs: [{ text: String(input.text) }],
    fontFamily: input.fontFamily,
    fontSize,
    ...(input.fontWeight !== undefined ? { fontWeight: input.fontWeight } : {}),
    width: availableWidth,
    ...(input.letterSpacing !== undefined ? { letterSpacing: input.letterSpacing } : {}),
    ...(input.lineHeight !== undefined ? { lineHeight: input.lineHeight } : {}),
    ...(input.paragraphSpacing !== undefined ? { paragraphSpacing: input.paragraphSpacing } : {}),
    ...(input.textTransform !== undefined ? { textTransform: input.textTransform } : {}),
    ...(input.maxLines !== undefined ? { maxLines: input.maxLines } : {}),
    ...(input.registeredFonts ? { registeredFonts: input.registeredFonts } : {}),
  });
  return {
    ok: true,
    value: {
      lines: out.lines.map((l) => l.runs.map((r) => r.text).join('')),
      widestLine: out.widestLine,
      height: out.height,
      truncated: out.truncated,
      approximate: out.approximate,
    },
  };
}
