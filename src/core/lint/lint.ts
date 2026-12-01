/**
 * Design lint: checks a board (or part of it) for problems that make a mockup look broken or unpolished,
 * and returns findings an agent can act on. Pure and deterministic.
 *
 * Rules:
 * - text-overflow: wrapped or multi-line text taller or wider than its box (without maxLines / shrink).
 * - overlap: siblings that partly overlap (not containment), excluding frames with children and edges.
 * - missing-font: a font that is not bundled, registered or installed (only when the installed list is known).
 * - approximate-font: a font without real metrics (measurement is an estimate).
 * - low-contrast: text below WCAG AA against the opaque color behind it (4.5:1, 3:1 for large text).
 * - off-grid: x, y, width or height not on the grid (only when a grid is given).
 * - inconsistent-spacing: gaps between siblings in a row or column that differ by a little (1 to 4 units).
 * - hard-coded-color: a literal color that equals a color token's value (should reference the token).
 * - empty-text: a text element with no text.
 */
import { backdropCandidates } from '../export/backdrop';
import { rotatedBounds } from '../model/geometry';
import type { BoardDocument, Bounds, Element } from '../model/types';
import { textLayoutFor, textPadding, type TextSpec } from '../text/layout';
import { fontStatus } from '../text/fonts';
import { builtinPalette, contrastRatio, parseColor } from '../theme';
import { resolveTokens } from '../tokens/resolve';
import type { TokenMode } from '../tokens/types';
import { tokenRefName } from '../tokens/validate';

export const LINT_RULES = [
  'text-overflow',
  'overlap',
  'missing-font',
  'approximate-font',
  'low-contrast',
  'off-grid',
  'inconsistent-spacing',
  'hard-coded-color',
  'empty-text',
] as const;
export type LintRule = (typeof LINT_RULES)[number];
export type LintSeverity = 'error' | 'warning' | 'info';

export interface LintFinding {
  rule: LintRule;
  severity: LintSeverity;
  /** Elements the finding is about (the first is the one to fix). */
  ids: string[];
  message: string;
  /** A concrete fix to apply with element.update, when one is obvious. */
  fix?: Record<string, unknown>;
}

export interface LintOptions {
  /** Only check these elements (and their descendants); default the whole board. */
  ids?: readonly string[];
  /** Rules to run; default all. */
  rules?: readonly LintRule[];
  /** Grid spacing for off-grid; the rule is skipped when absent or 0. */
  grid?: number;
  /** Installed font families (missing-font is skipped while unknown). */
  installedFonts?: readonly string[];
  /** Token mode the colors are judged in; default light. */
  mode?: TokenMode;
  /** At most this many findings are returned; default 200. */
  limit?: number;
}

export interface LintResult {
  findings: LintFinding[];
  /** Findings per rule before the limit. */
  counts: Partial<Record<LintRule, number>>;
  truncated: boolean;
  checked: number;
}

type TextEl = Extract<Element, { type: 'text' | 'sticky' | 'flowNode' }>;
const isText = (e: Element): e is TextEl => e.type === 'text' || e.type === 'sticky' || e.type === 'flowNode';
const r1 = (n: number): number => Math.round(n * 10) / 10;

function scopeOf(doc: Pick<BoardDocument, 'elements'>, ids: readonly string[] | undefined): Element[] {
  if (!ids) return doc.elements.filter((e) => !e.id.includes('::'));
  const want = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of doc.elements) {
      if (!want.has(e.id) && e.parentId !== undefined && want.has(e.parentId)) {
        want.add(e.id);
        grew = true;
      }
    }
  }
  return doc.elements.filter((e) => want.has(e.id));
}

export function lintBoard(doc: Pick<BoardDocument, 'elements' | 'tokens' | 'fonts'>, options: LintOptions = {}): LintResult {
  const rules = new Set<LintRule>(options.rules ?? LINT_RULES);
  const scope = scopeOf(doc, options.ids);
  const tokens = resolveTokens(doc.tokens, options.mode ?? 'light');
  const palette = builtinPalette(options.mode === 'dark' ? 'dark' : 'light');
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const order = new Map(doc.elements.map((e, i) => [e.id, i]));
  const findings: LintFinding[] = [];
  const add = (f: LintFinding): void => {
    if (rules.has(f.rule)) findings.push(f);
  };

  const family = (f: string): string => {
    const name = tokenRefName(f);
    return name === undefined ? f : (tokens.fonts.get(name) ?? 'sans-serif');
  };
  const color = (c: string | undefined): string | undefined => {
    if (c === undefined) return undefined;
    const name = tokenRefName(c);
    const v = name === undefined ? c : tokens.colors.get(name);
    if (v === undefined || v === 'theme:default') return undefined;
    return parseColor(v) ? v : undefined;
  };
  /** Opaque color an element paints (fill or the middle of its fill gradient), if any. */
  const opaqueFill = (e: Element): string | undefined => {
    if (e.type === 'text' || e.type === 'image' || e.type === 'edge' || e.type === 'icon' || e.type === 'line' || e.type === 'arrow') return undefined;
    const g = e.style.fillGradient;
    if (g) {
      const stop = [...g.stops].sort((a, b) => a.offset - b.offset)[Math.floor(g.stops.length / 2)];
      // Stops may reference color tokens.
      const sc = color(stop?.color);
      return sc && (parseColor(sc)?.a ?? 0) >= 1 ? sc : undefined;
    }
    if (e.style.fill === 'theme:default') return e.type === 'sticky' ? '#fff59d' : undefined;
    const c = color(e.style.fill);
    return c && (parseColor(c)?.a ?? 0) >= 1 ? c : undefined;
  };

  for (const el of scope) {
    if (isText(el)) {
      const text = el.runs.map((r) => r.text).join('');
      const fam = family(el.fontFamily);
      if (text.trim() === '' && el.type === 'text') {
        add({ rule: 'empty-text', severity: 'info', ids: [el.id], message: `text ${el.id} is empty` });
      }
      const status = fontStatus(fam, doc.fonts ?? [], options.installedFonts);
      if (status === 'missing') {
        add({
          rule: 'missing-font',
          severity: 'error',
          ids: [el.id],
          message: `font "${fam}" is not bundled, registered or installed; it renders as sans-serif`,
          fix: { fontFamily: 'Inter' },
        });
      }
      const pad = textPadding(el.type);
      const layout = textLayoutFor(el, el as TextSpec, pad, fam, doc.fonts ?? []);
      if (layout.approximate && status !== 'missing' && status !== 'generic') {
        add({ rule: 'approximate-font', severity: 'info', ids: [el.id], message: `font "${fam}" has no metrics here, so its size is an estimate; use a bundled font or font.register` });
      }
      if (text.trim() !== '' && el.textFit !== 'shrink') {
        const needH = layout.height + 2 * pad;
        const needW = layout.widestLine + 2 * pad;
        const tooTall = needH > el.height + 1;
        const tooWide = el.textWrap !== 'wrap' && needW > el.width + 1;
        if ((tooTall || tooWide) && el.sizing?.height !== 'hug' && el.sizing?.width !== 'hug') {
          const fix: Record<string, unknown> = {};
          if (tooTall) fix['height'] = Math.ceil(needH);
          if (tooWide) fix['width'] = Math.ceil(needW);
          add({
            rule: 'text-overflow',
            severity: 'error',
            ids: [el.id],
            message:
              `text ${el.id} needs ${Math.ceil(needW)}x${Math.ceil(needH)} but its box is ${r1(el.width)}x${r1(el.height)}` +
              ' (grow it, set sizing hug, maxLines or textFit "shrink")',
            fix,
          });
        }
      }
      // Contrast of the text color against the opaque color directly behind it.
      const fg = color(el.textColor ?? el.style.stroke);
      const bg = (el.type !== 'text' ? opaqueFill(el) : undefined) ??
        backdropCandidates(el, doc.elements, byId, order.get(el.id)).map(opaqueFill).find((c) => c !== undefined) ??
        palette.background;
      if (fg && text.trim() !== '' && !el.textGradient) {
        const ratio = contrastRatio(fg, bg);
        const large = el.fontSize >= 24 || (el.fontSize >= 18.66 && (el.fontWeight ?? 400) >= 700);
        const need = large ? 3 : 4.5;
        if (Number.isFinite(ratio) && ratio < need) {
          add({
            rule: 'low-contrast',
            severity: 'warning',
            ids: [el.id],
            message: `text ${el.id} contrast is ${r1(ratio)}:1 against ${bg}; WCAG AA needs ${need}:1 for ${large ? 'large' : 'body'} text`,
          });
        }
      }
    }

    if (options.grid && options.grid > 0 && el.type !== 'edge' && el.type !== 'freehand' && !el.id.includes('::')) {
      const g = options.grid;
      const off = (['x', 'y', 'width', 'height'] as const).filter((k) => Math.abs(el[k] / g - Math.round(el[k] / g)) > 1e-6);
      if (off.length > 0) {
        const fix = Object.fromEntries(off.map((k) => [k, Math.max(k === 'width' || k === 'height' ? g : -Infinity, Math.round(el[k] / g) * g)]));
        add({ rule: 'off-grid', severity: 'info', ids: [el.id], message: `${el.id}: ${off.join(', ')} not on the ${g} grid`, fix });
      }
    }

    // Literal colors that equal a token value: reference the token instead.
    for (const [field, value] of [
      ['fill', el.style.fill],
      ['stroke', el.style.stroke],
      ['textColor', (el as { textColor?: string }).textColor],
    ] as const) {
      if (typeof value !== 'string' || !value.startsWith('#')) continue;
      const norm = value.toLowerCase();
      const match = [...tokens.colors].find(([, v]) => v.toLowerCase() === norm);
      if (match) {
        add({
          rule: 'hard-coded-color',
          severity: 'info',
          ids: [el.id],
          message: `${el.id}.${field} is ${value}, the value of token "${match[0]}"; reference it so themes and modes apply`,
          fix: { [field]: `token:${match[0]}` },
        });
      }
    }
  }

  // Sibling checks: overlaps and near-equal gaps, per parent.
  const groups = new Map<string, Element[]>();
  for (const el of scope) {
    if (el.type === 'edge' || el.id.includes('::')) continue;
    const key = el.parentId ?? '';
    const list = groups.get(key) ?? [];
    list.push(el);
    groups.set(key, list);
  }
  const hasKids = new Set(doc.elements.map((e) => e.parentId).filter((p): p is string => p !== undefined));
  for (const list of groups.values()) {
    const parent = list[0]?.parentId !== undefined ? byId.get(list[0].parentId) : undefined;
    const laidOut = parent?.type === 'frame' && parent.layout !== undefined;
    const boxes = list.map((e) => ({ e, b: rotatedBounds(e) }));
    if (rules.has('overlap')) {
      for (let i = 0; i < boxes.length && findings.length < 2000; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          if (a.e.ignoreLayout || b.e.ignoreLayout) continue;
          if (hasKids.has(a.e.id) || hasKids.has(b.e.id)) continue;
          const ov = overlapArea(a.b, b.b);
          if (ov <= 0) continue;
          const small = Math.min(area(a.b), area(b.b));
          // Containment is usually intentional (a label on a card); partial overlap usually is not.
          if (small > 0 && ov >= small * 0.98) continue;
          if (ov < 4) continue;
          add({
            rule: 'overlap',
            severity: 'warning',
            ids: [b.e.id, a.e.id],
            message: `${b.e.id} partly overlaps ${a.e.id} (${Math.round(ov)} square units)`,
          });
        }
      }
    }
    if (rules.has('inconsistent-spacing') && !laidOut) spacingFindings(boxes).forEach(add);
  }

  const counts: Partial<Record<LintRule, number>> = {};
  for (const f of findings) counts[f.rule] = (counts[f.rule] ?? 0) + 1;
  const rank: Record<LintSeverity, number> = { error: 0, warning: 1, info: 2 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
  const limit = options.limit ?? 200;
  return { findings: findings.slice(0, limit), counts, truncated: findings.length > limit, checked: scope.length };
}

const area = (b: Bounds): number => Math.max(0, b.width) * Math.max(0, b.height);

function overlapArea(a: Bounds, b: Bounds): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Rows and columns of siblings whose gaps almost match: a gap within 1 to 4 units of the most common gap
 * in the same row/column is probably a mistake (8 vs 10, 16 vs 15).
 */
function spacingFindings(boxes: readonly { e: Element; b: Bounds }[]): LintFinding[] {
  const out: LintFinding[] = [];
  for (const axis of ['x', 'y'] as const) {
    const cross = axis === 'x' ? 'y' : 'x';
    const size = axis === 'x' ? 'width' : 'height';
    const crossSize = axis === 'x' ? 'height' : 'width';
    // Group by overlapping cross range (same row for x, same column for y).
    const lines: { e: Element; b: Bounds }[][] = [];
    for (const item of [...boxes].sort((p, q) => p.b[cross] - q.b[cross])) {
      const line = lines.find((l) => l.some((o) => o.b[cross] < item.b[cross] + item.b[crossSize] && item.b[cross] < o.b[cross] + o.b[crossSize]));
      if (line) line.push(item);
      else lines.push([item]);
    }
    for (const line of lines) {
      if (line.length < 3) continue;
      const sorted = [...line].sort((p, q) => p.b[axis] - q.b[axis]);
      const gaps: { gap: number; a: Element; b: Element; pos: number }[] = [];
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1]!;
        const cur = sorted[i]!;
        const gap = cur.b[axis] - (prev.b[axis] + prev.b[size]);
        if (gap >= 0) gaps.push({ gap: Math.round(gap * 100) / 100, a: prev.e, b: cur.e, pos: cur.e[axis] });
      }
      if (gaps.length < 2) continue;
      const freq = new Map<number, number>();
      for (const g of gaps) freq.set(g.gap, (freq.get(g.gap) ?? 0) + 1);
      const [mode, n] = [...freq].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0]!;
      if (n < 2) continue;
      for (const g of gaps) {
        const d = Math.abs(g.gap - mode);
        if (d >= 0.5 && d <= 4) {
          out.push({
            rule: 'inconsistent-spacing',
            severity: 'warning',
            ids: [g.b.id, g.a.id],
            message: `gap between ${g.a.id} and ${g.b.id} is ${g.gap} but the other gaps in this ${axis === 'x' ? 'row' : 'column'} are ${mode}`,
            fix: { [axis]: Math.round((g.pos - (g.gap - mode)) * 100) / 100 },
          });
        }
      }
    }
  }
  return out;
}
