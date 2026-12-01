// Pure text run model: restricted runs (bold, italic, underline), whitelist
// HTML import, escaping, range styling, and SVG data URI helper.
import type { TextRun } from '../model/types';

export type RunStyleKey = 'bold' | 'italic' | 'underline' | 'strike';
/** Boolean styles plus the per-run color and weight. */
export type RunStyle = Partial<Record<RunStyleKey, boolean>> & { color?: string; fontWeight?: number };

const STYLE_KEYS: readonly RunStyleKey[] = ['bold', 'italic', 'underline', 'strike'];

const RUN_COLOR_RE = /^(?:#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|token:[A-Za-z0-9._-]{1,64})$/;

/** A valid run color (hex or Token_Reference). */
export function isRunColor(v: unknown): v is string {
  return typeof v === 'string' && RUN_COLOR_RE.test(v);
}

/** A valid run weight (integer 100 to 900 in steps of 100). */
export function isRunWeight(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 100 && v <= 900 && v % 100 === 0;
}

function makeRun(text: string, style: RunStyle): TextRun {
  const run: TextRun = { text };
  if (style.bold) run.bold = true;
  if (style.italic) run.italic = true;
  if (style.underline) run.underline = true;
  if (style.strike) run.strike = true;
  if (isRunColor(style.color)) run.color = style.color;
  if (isRunWeight(style.fontWeight)) run.fontWeight = style.fontWeight;
  return run;
}

function sameStyle(a: TextRun, b: TextRun): boolean {
  return (
    !!a.bold === !!b.bold &&
    !!a.italic === !!b.italic &&
    !!a.underline === !!b.underline &&
    !!a.strike === !!b.strike &&
    a.color === b.color &&
    a.fontWeight === b.fontWeight
  );
}

/**
 * Sets (or clears, with undefined) the run color or weight on the character range [start, end).
 * Used by the text editor for mixed colors and weights inside one text element.
 */
export function applyValueToRange(
  runs: readonly TextRun[],
  start: number,
  end: number,
  key: 'color' | 'fontWeight',
  value: string | number | undefined,
): TextRun[] {
  const total = runsLength(runs);
  const s = Math.max(0, Math.min(start, end, total));
  const e = Math.min(total, Math.max(start, end));
  if (s >= e) return normalizeRuns(runs);
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const rs = pos;
    const re = pos + r.text.length;
    pos = re;
    if (re <= s || rs >= e) {
      out.push(r);
      continue;
    }
    const a = Math.max(s, rs) - rs;
    const b = Math.min(e, re) - rs;
    if (a > 0) out.push(makeRun(r.text.slice(0, a), r));
    const styled: RunStyle = { ...r };
    if (value === undefined) delete styled[key];
    else (styled as Record<string, unknown>)[key] = value;
    out.push(makeRun(r.text.slice(a, b), styled));
    if (b < r.text.length) out.push(makeRun(r.text.slice(b), r));
  }
  return normalizeRuns(out);
}

/** Drops empty runs, strips unknown/false props, and merges adjacent equal-style runs. */
export function normalizeRuns(runs: readonly TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (typeof r.text !== 'string' || r.text === '') continue;
    const next = makeRun(r.text, r);
    const last = out[out.length - 1];
    if (last && sameStyle(last, next)) last.text += next.text;
    else out.push(next);
  }
  return out;
}

export function runsToPlainText(runs: readonly TextRun[]): string {
  return runs.map((r) => r.text).join('');
}

export function runsLength(runs: readonly TextRun[]): number {
  return runs.reduce((n, r) => n + r.text.length, 0);
}

/** Builds runs from plain text with a uniform style. */
export function plainTextToRuns(text: string, style: RunStyle = {}): TextRun[] {
  return normalizeRuns([makeRun(text, style)]);
}

/**
 * Applies (or removes) one style on the character range [start, end).
 * Offsets are clamped to the text length; a collapsed range is a no-op.
 */
export function applyStyleToRange(
  runs: readonly TextRun[],
  start: number,
  end: number,
  key: RunStyleKey,
  value: boolean,
): TextRun[] {
  const total = runsLength(runs);
  const s = Math.max(0, Math.min(start, end, total));
  const e = Math.min(total, Math.max(start, end));
  if (s >= e) return normalizeRuns(runs);
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const rs = pos;
    const re = pos + r.text.length;
    pos = re;
    if (re <= s || rs >= e) {
      out.push(r);
      continue;
    }
    const a = Math.max(s, rs) - rs;
    const b = Math.min(e, re) - rs;
    if (a > 0) out.push(makeRun(r.text.slice(0, a), r));
    out.push(makeRun(r.text.slice(a, b), { ...r, [key]: value }));
    if (b < r.text.length) out.push(makeRun(r.text.slice(b), r));
  }
  return normalizeRuns(out);
}

/** True if every character in [start, end) has the style (used for toggle state). */
export function rangeHasStyle(
  runs: readonly TextRun[],
  start: number,
  end: number,
  key: RunStyleKey,
): boolean {
  const s = Math.min(start, end);
  const e = Math.max(start, end);
  let pos = 0;
  let seen = false;
  for (const r of runs) {
    const rs = pos;
    const re = pos + r.text.length;
    pos = re;
    if (re <= s || rs >= e) continue;
    seen = true;
    if (!r[key]) return false;
  }
  return seen;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(text: string): string {
  return escapeHtml(text).replace(/&#39;/g, '&apos;');
}

/** Attributes carrying the run color and weight in editor HTML (applied as styles by the editor via CSSOM). */
export const RUN_COLOR_ATTR = 'data-ob-color';
export const RUN_WEIGHT_ATTR = 'data-ob-weight';

/**
 * Serialises runs to whitelisted, escaped HTML: b, i, u, s, br, and `<span data-ob-color data-ob-weight>` for
 * run colors and weights (data attributes, not inline styles, so a strict CSP keeps working).
 */
export function runsToHtml(runs: readonly TextRun[]): string {
  return normalizeRuns(runs)
    .map((r) => {
      let html = escapeHtml(r.text).replace(/\r?\n/g, '<br>');
      if (r.strike) html = `<s>${html}</s>`;
      if (r.underline) html = `<u>${html}</u>`;
      if (r.italic) html = `<i>${html}</i>`;
      if (r.bold) html = `<b>${html}</b>`;
      if (r.color !== undefined || r.fontWeight !== undefined) {
        const attrs = [
          r.color !== undefined ? ` ${RUN_COLOR_ATTR}="${escapeHtml(r.color)}"` : '',
          r.fontWeight !== undefined ? ` ${RUN_WEIGHT_ATTR}="${r.fontWeight}"` : '',
        ].join('');
        html = `<span${attrs}>${html}</span>`;
      }
      return html;
    })
    .join('');
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '';
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? m;
  });
}

const TAG_RE = /<(!--[\s\S]*?-->|[^>]*>?)/g;
const DROP_CONTENT_TAGS = new Set(['script', 'style', 'template', 'iframe', 'object', 'noscript']);
const BOLD_TAGS = new Set(['b', 'strong']);
const ITALIC_TAGS = new Set(['i', 'em']);
const UNDERLINE_TAGS = new Set(['u']);
const STRIKE_TAGS = new Set(['s', 'strike', 'del']);

/** Reads one quoted attribute value from a tag body. */
function attrValue(body: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(body);
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : undefined;
}
const BLOCK_TAGS = new Set(['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr']);

/**
 * Imports arbitrary (e.g. pasted) HTML into runs, keeping only bold, italic,
 * underline, strikethrough, line breaks, and the run color / weight of OpenBoard's own
 * `<span data-ob-color data-ob-weight>` markup (values are validated). Everything else (tags,
 * other attributes, scripts, styles) is discarded; text content is entity-decoded, never executed.
 */
export function htmlToRuns(html: string): TextRun[] {
  const out: TextRun[] = [];
  let bold = 0;
  let italic = 0;
  let underline = 0;
  let strike = 0;
  /** Open spans; each entry is the color/weight it sets (or nothing for a span without them). */
  const spans: RunStyle[] = [];
  let dropDepth = 0;
  let dropTag = '';
  const emit = (text: string): void => {
    if (!text) return;
    const style: RunStyle = { bold: bold > 0, italic: italic > 0, underline: underline > 0, strike: strike > 0 };
    for (const s of spans) {
      if (s.color !== undefined) style.color = s.color;
      if (s.fontWeight !== undefined) style.fontWeight = s.fontWeight;
    }
    out.push(makeRun(text, style));
  };
  const newline = (): void => {
    const last = out[out.length - 1];
    if (out.length > 0 && !(last && last.text.endsWith('\n'))) emit('\n');
  };
  let idx = 0;
  TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_RE.exec(html)) !== null) {
    if (dropDepth === 0) emit(decodeEntities(html.slice(idx, m.index)));
    idx = m.index + m[0].length;
    const body = m[1] ?? '';
    if (body.startsWith('!--')) continue;
    const tm = /^(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)/.exec(body);
    if (!tm) {
      continue;
    }
    const closing = tm[1] === '/';
    const name = (tm[2] ?? '').toLowerCase();
    const selfClosing = /\/\s*>?$/.test(body);
    if (dropDepth > 0) {
      if (name === dropTag) {
        if (closing) dropDepth--;
        else if (!selfClosing) dropDepth++;
      }
      continue;
    }
    if (DROP_CONTENT_TAGS.has(name)) {
      if (!closing && !selfClosing) {
        dropDepth = 1;
        dropTag = name;
      }
      continue;
    }
    const delta = closing ? -1 : 1;
    if (BOLD_TAGS.has(name)) bold = Math.max(0, bold + delta);
    else if (ITALIC_TAGS.has(name)) italic = Math.max(0, italic + delta);
    else if (UNDERLINE_TAGS.has(name)) underline = Math.max(0, underline + delta);
    else if (STRIKE_TAGS.has(name)) strike = Math.max(0, strike + delta);
    else if (name === 'span' && !selfClosing) {
      if (closing) spans.pop();
      else {
        const color = attrValue(body, RUN_COLOR_ATTR);
        const weight = Number(attrValue(body, RUN_WEIGHT_ATTR));
        spans.push({ ...(isRunColor(color) ? { color } : {}), ...(isRunWeight(weight) ? { fontWeight: weight } : {}) });
      }
    } else if (name === 'br') emit('\n');
    else if (BLOCK_TAGS.has(name) && closing) newline();
  }
  if (dropDepth === 0) emit(decodeEntities(html.slice(idx)));
  const merged = normalizeRuns(out);
  // Trim a single trailing newline introduced by a closing block tag.
  const last = merged[merged.length - 1];
  if (last && last.text.endsWith('\n') && /<\/(p|div|li|h[1-6]|tr)\s*>\s*$/i.test(html)) {
    last.text = last.text.slice(0, -1);
    return normalizeRuns(merged);
  }
  return merged;
}

/** Encodes SVG markup as a base64-free image data URI usable only as <img src>. */
export function svgToDataUri(svg: string): string {
  const encoded = encodeURIComponent(svg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}

export { STYLE_KEYS };
