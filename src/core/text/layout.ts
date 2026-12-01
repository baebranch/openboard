/**
 * Text layout: the single source of line breaking and sizing for the Renderer, the Layout_Pass (hug), the
 * on-canvas text editor and `measure()`. Pure and deterministic.
 *
 * Widths come from real font metrics when the family is bundled or registered with the board, otherwise
 * from a synthetic glyph table (`approximate: true`). Letter spacing, line height, paragraph spacing,
 * text transform, per-run weights, max lines (with an ellipsis) and shrink-to-fit are applied here.
 */
import type { TextProps, TextRun, TextTransform } from '../model/types';
import { resolveFontMetrics, type FontMetrics, type RegisteredFontInfo } from './fonts';

/** Default line height multiplier (also what boards without `lineHeight` use). */
export const DEFAULT_LINE_HEIGHT = 1.2;
export const ELLIPSIS = '\u2026';

export interface TextLayoutInput {
  runs: readonly TextRun[];
  /** Resolved family (Token_References already resolved). */
  fontFamily: string;
  fontSize: number;
  /** Element weight; default 400. */
  fontWeight?: number;
  /** Available line width; Infinity breaks only at explicit newlines. */
  width: number;
  letterSpacing?: number;
  lineHeight?: number;
  paragraphSpacing?: number;
  textTransform?: TextTransform;
  maxLines?: number;
  /** Fonts registered with the board, for their stored metrics. */
  registeredFonts?: readonly RegisteredFontInfo[];
}

export interface LaidLine {
  /** Styled pieces of the line (transformed text; collapsed whitespace when wrapping). */
  runs: TextRun[];
  /** UTF-16 offset in the source text where the line starts. */
  start: number;
  width: number;
  /** Top of the line box, relative to the top of the text block. */
  top: number;
  /** True for the last line of a paragraph (an explicit newline or the end of the text follows). */
  paragraphEnd: boolean;
}

export interface TextLayout {
  lines: LaidLine[];
  widestLine: number;
  height: number;
  /** Line box height in canvas units. */
  lineBox: number;
  /** Distance from the top of a line box to its baseline. */
  baseline: number;
  /** True when lines were cut by `maxLines`. */
  truncated: boolean;
  /** True when the family has no real metrics (neither bundled nor registered). */
  approximate: boolean;
  fontSize: number;
}

// --- synthetic glyph table (families without real metrics) --------------------------------------

function buildTable(): number[] {
  const table: number[] = [];
  const set = (chars: string, w: number): void => {
    for (const c of chars) table[c.charCodeAt(0) - 32] = w;
  };
  for (let i = 0; i < 95; i++) table[i] = 0.55;
  set(' ', 0.28);
  set("!',.:;|il`", 0.26);
  set('()-/[\\]Ifjrt{}', 0.34);
  set('"*^', 0.4);
  set('0123456789', 0.56);
  set('#$&?_abdeghknopqsuvxyzcL', 0.55);
  set('+<=>~', 0.58);
  set('ABCDEFGHJKNPRSTUVXYZ', 0.67);
  set('OQGDHMNU', 0.74);
  set('mw', 0.82);
  set('MW', 0.92);
  set('@', 1.0);
  return table;
}

const TABLE = buildTable();
const FALLBACK_EM = 1.0;

function syntheticEm(ch: string): number {
  const code = ch.charCodeAt(0);
  if (ch.length === 1 && code >= 32 && code <= 126) return TABLE[code - 32]!;
  return FALLBACK_EM;
}

function weightFactor(weight: number): number {
  const w = Number.isFinite(weight) ? Math.min(900, Math.max(100, weight)) : 400;
  return 1 + ((w - 400) / 500) * 0.1;
}

/**
 * Synthetic vertical metrics, chosen so the legacy baseline is kept exactly: at line height 1.2 the
 * baseline sits 1.0 em below the top of the line box, as it always has.
 */
const SYNTHETIC_ASCENT = 1.0;
const SYNTHETIC_DESCENT = 0.2;

// --- transform --------------------------------------------------------------------------------

/** Changes case one code point at a time (a case mapping that changes length, like ß, is skipped). */
export function transformChars(chars: readonly string[], mode: TextTransform | undefined): string[] {
  if (!mode || mode === 'none') return [...chars];
  const one = (ch: string, up: boolean): string => {
    const m = up ? ch.toUpperCase() : ch.toLowerCase();
    return Array.from(m).length === 1 ? m : ch;
  };
  if (mode === 'uppercase') return chars.map((c) => one(c, true));
  if (mode === 'lowercase') return chars.map((c) => one(c, false));
  let start = true;
  return chars.map((c) => {
    const out = start && /\p{L}/u.test(c) ? one(c, true) : c;
    if (/\s/.test(c)) start = true;
    else if (/\p{L}|\p{N}/u.test(c)) start = false;
    return out;
  });
}

/** Applies a text transform to a string (one code point at a time, as the layout does). */
export function transformText(text: string, mode: TextTransform | undefined): string {
  return transformChars(Array.from(text), mode).join('');
}

// --- layout -----------------------------------------------------------------------------------

/** Effective weight of a run: its own weight or the element's, at least 700 when bold. */
export function runWeight(run: TextRun, base: number): number {
  const w = run.fontWeight ?? base;
  return run.bold ? Math.max(700, w) : w;
}

interface Glyph {
  ch: string;
  run: TextRun;
  /** UTF-16 offset in the source text. */
  at: number;
  w: number;
  /** Width of a plain space in this glyph's run (what collapsed whitespace measures as). */
  sw: number;
}

export function layoutText(input: TextLayoutInput): TextLayout {
  const size = input.fontSize;
  const base = input.fontWeight ?? 400;
  const spacing = input.letterSpacing ?? 0;
  const lh = (input.lineHeight ?? DEFAULT_LINE_HEIGHT) * size;
  const registered = input.registeredFonts ?? [];
  const metricsCache = new Map<number, FontMetrics | undefined>();
  const metricsFor = (w: number): FontMetrics | undefined => {
    if (!metricsCache.has(w)) metricsCache.set(w, resolveFontMetrics(input.fontFamily, w, registered));
    return metricsCache.get(w);
  };
  const baseMetrics = metricsFor(base);
  const approximate = baseMetrics === undefined;

  const charWidth = (ch: string, weight: number): number => {
    const m = metricsFor(weight);
    let em: number;
    if (m) em = m.advance(ch.codePointAt(0)!) ?? (/\s/.test(ch) ? (m.advance(32) ?? 0.25) : m.fallback);
    else em = syntheticEm(ch) * weightFactor(weight);
    return em * size + spacing;
  };

  // Flatten runs to glyphs and split paragraphs at newlines (\r\n, \r or \n), remembering where each
  // paragraph starts in the source (empty paragraphs have no glyph to carry it).
  const paragraphs: Glyph[][] = [[]];
  const paraStarts: number[] = [0];
  let at = 0;
  let afterCR = false;
  for (const run of input.runs) {
    const src = Array.from(run.text);
    const shown = transformChars(src, input.textTransform);
    const weight = runWeight(run, base);
    for (let i = 0; i < src.length; i++) {
      const ch = src[i]!;
      if (ch === '\n' && afterCR) paraStarts[paraStarts.length - 1] = at + 1;
      else if (ch === '\n' || ch === '\r') {
        paragraphs.push([]);
        paraStarts.push(at + 1);
      } else {
        paragraphs[paragraphs.length - 1]!.push({ ch: shown[i]!, run, at, w: charWidth(shown[i]!, weight), sw: charWidth(' ', weight) });
      }
      afterCR = ch === '\r';
      at += ch.length;
    }
  }

  type Raw = { glyphs: Glyph[]; start: number; paragraphEnd: boolean };
  const raw: Raw[] = [];
  const wrap = Number.isFinite(input.width);
  paragraphs.forEach((para, pi) => {
    const start0 = paraStarts[pi] ?? 0;
    if (!wrap) {
      raw.push({ glyphs: para, start: para[0]?.at ?? start0, paragraphEnd: true });
      return;
    }
    const lines = wrapParagraph(para, input.width);
    if (lines.length === 0) raw.push({ glyphs: [], start: start0, paragraphEnd: true });
    else lines.forEach((g, i) => raw.push({ glyphs: g, start: g[0]?.at ?? start0, paragraphEnd: i === lines.length - 1 }));
  });

  let truncated = false;
  let kept = raw;
  const max = input.maxLines;
  if (max !== undefined && max >= 1 && raw.length > max) {
    truncated = true;
    kept = raw.slice(0, max);
    const last = kept[kept.length - 1]!;
    const ref = last.glyphs[last.glyphs.length - 1] ?? raw[max]!.glyphs[0];
    const run = ref?.run ?? input.runs[0] ?? { text: '' };
    const ew = runWeight(run, base);
    const ell: Glyph = { ch: ELLIPSIS, run, at: ref?.at ?? last.start, w: charWidth(ELLIPSIS, ew), sw: charWidth(' ', ew) };
    const glyphs = [...last.glyphs];
    const widthOf = (gs: readonly Glyph[]): number => gs.reduce((s, g) => s + g.w, 0);
    while (glyphs.length > 0 && (/\s/.test(glyphs[glyphs.length - 1]!.ch) || (wrap && widthOf(glyphs) + ell.w > input.width))) glyphs.pop();
    kept[kept.length - 1] = { ...last, glyphs: [...glyphs, ell], paragraphEnd: true };
  }

  const metrics = baseMetrics;
  const ascent = (metrics?.ascent ?? SYNTHETIC_ASCENT) * size;
  const descent = (metrics?.descent ?? SYNTHETIC_DESCENT) * size;
  const baseline = (lh - (ascent + descent)) / 2 + ascent;
  const para = input.paragraphSpacing ?? 0;

  const lines: LaidLine[] = [];
  let top = 0;
  let widest = 0;
  kept.forEach((l, i) => {
    const width = l.glyphs.reduce((s, g) => s + g.w, 0);
    widest = Math.max(widest, width);
    lines.push({ runs: toRuns(l.glyphs), start: l.start, width, top, paragraphEnd: l.paragraphEnd });
    top += lh;
    if (l.paragraphEnd && i < kept.length - 1) top += para;
  });
  return { lines, widestLine: widest, height: top, lineBox: lh, baseline, truncated, approximate, fontSize: size };
}

/** Greedy word wrap: whitespace collapses to one space between words; overlong words break per character. */
function wrapParagraph(para: readonly Glyph[], width: number): Glyph[][] {
  const words: Glyph[][] = [];
  const gaps: (Glyph | undefined)[] = [];
  let cur: Glyph[] = [];
  let gap: Glyph | undefined;
  for (const g of para) {
    if (/\s/.test(g.ch)) {
      if (cur.length > 0) {
        words.push(cur);
        gaps.push(gap);
        cur = [];
        gap = undefined;
      }
      gap ??= g;
    } else cur.push(g);
  }
  if (cur.length > 0) {
    words.push(cur);
    gaps.push(gap);
  }
  if (words.length === 0) return [];
  const lines: Glyph[][] = [];
  let line: Glyph[] = [];
  let lineW = 0;
  const sum = (gs: readonly Glyph[]): number => gs.reduce((s, g) => s + g.w, 0);
  words.forEach((word, wi) => {
    const wordW = sum(word);
    const g = gaps[wi];
    const space: Glyph | undefined = g ? { ...g, ch: ' ', w: g.sw } : undefined;
    const spaceW = space ? space.w : 0;
    if (line.length > 0 && lineW + spaceW + wordW <= width) {
      if (space) line.push(space);
      line.push(...word);
      lineW += spaceW + wordW;
      return;
    }
    if (line.length > 0) {
      lines.push(line);
      line = [];
      lineW = 0;
    }
    if (wordW <= width) {
      line = [...word];
      lineW = wordW;
      return;
    }
    for (const ch of word) {
      if (line.length > 0 && lineW + ch.w > width) {
        lines.push(line);
        line = [];
        lineW = 0;
      }
      line.push(ch);
      lineW += ch.w;
    }
  });
  if (line.length > 0) lines.push(line);
  return lines;
}

/** Merges consecutive glyphs of the same source run into styled runs. */
function toRuns(glyphs: readonly Glyph[]): TextRun[] {
  const out: TextRun[] = [];
  let last: TextRun | undefined;
  for (const g of glyphs) {
    if (last === g.run) out[out.length - 1]!.text += g.ch;
    else {
      out.push({ ...g.run, text: g.ch });
      last = g.run;
    }
  }
  return out;
}

/**
 * Shrink-to-fit: the largest font size (at most `input.fontSize`, at least 1, in steps of 0.5) whose
 * layout fits `box` (height always; width too when not wrapping). Returns that layout.
 */
export function fitText(input: TextLayoutInput, box: { width: number; height: number }): TextLayout {
  const fits = (l: TextLayout): boolean =>
    l.height <= box.height + 1e-6 && (Number.isFinite(input.width) || l.widestLine <= box.width + 1e-6) && !l.truncated;
  const full = layoutText(input);
  if (fits(full) || input.fontSize <= 1) return full;
  let lo = 2; // in half units: 1px
  let hi = Math.floor(input.fontSize * 2);
  let best: TextLayout | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const l = layoutText({ ...input, fontSize: mid / 2 });
    if (fits(l)) {
      best = l;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best ?? layoutText({ ...input, fontSize: 1 });
}

/** Text properties an element (or a label) lays out with. */
export type TextSpec = Pick<TextProps, 'runs' | 'fontFamily' | 'fontSize' | 'align'> &
  Partial<
    Pick<
      TextProps,
      | 'fontWeight'
      | 'textWrap'
      | 'letterSpacing'
      | 'lineHeight'
      | 'paragraphSpacing'
      | 'textTransform'
      | 'textDecoration'
      | 'maxLines'
      | 'textFit'
      | 'textGradient'
    >
  >;

/** Inset between an element's box and its text, per type (the Renderer's text padding). */
export function textPadding(type: string): number {
  return type === 'sticky' ? 8 : type === 'flowNode' ? 4 : 0;
}

/**
 * The layout an element's text renders with: wraps at the box width minus padding when `textWrap` is
 * `wrap`, and shrinks to the box when `textFit` is `shrink`. The Renderer, the Layout_Pass and the
 * on-canvas editor all call this, so they agree on every line break.
 */
export function textLayoutFor(
  box: { width: number; height: number },
  t: TextSpec,
  pad: number,
  /** Resolved family (Token_References already resolved). */
  fontFamily: string,
  registeredFonts: readonly RegisteredFontInfo[] = [],
): TextLayout {
  const input: TextLayoutInput = {
    runs: t.runs,
    fontFamily,
    fontSize: t.fontSize,
    ...(t.fontWeight !== undefined ? { fontWeight: t.fontWeight } : {}),
    width: t.textWrap === 'wrap' ? box.width - 2 * pad : Infinity,
    ...(t.letterSpacing !== undefined ? { letterSpacing: t.letterSpacing } : {}),
    ...(t.lineHeight !== undefined ? { lineHeight: t.lineHeight } : {}),
    ...(t.paragraphSpacing !== undefined ? { paragraphSpacing: t.paragraphSpacing } : {}),
    ...(t.textTransform !== undefined ? { textTransform: t.textTransform } : {}),
    ...(t.maxLines !== undefined ? { maxLines: t.maxLines } : {}),
    registeredFonts,
  };
  return t.textFit === 'shrink'
    ? fitText(input, { width: Math.max(1, box.width - 2 * pad), height: Math.max(1, box.height - 2 * pad) })
    : layoutText(input);
}
