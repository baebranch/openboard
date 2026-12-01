/**
 * Layout_Pass: resolves `hug` sizes innermost-first, then `fill` sizes and positions
 * outermost-first, using `arrangeStack` for placement. Pure and deterministic: no vscode,
 * DOM, or I/O. The stored `sizing` of an element is never modified; degradation rules are
 * evaluation-time substitutions only.
 *
 * Notes on behavior:
 * - Children with `ignoreLayout` (and `edge` elements) are not arranged or sized by their
 *   parent. They are shifted with the parent when it moves, so they keep their offset.
 * - A hug Layout_Frame or hug text element that is not arranged by a parent still resolves
 *   its own hug size (hug depends only on content).
 * - Wrapped text with a hug height depends on its final width. The pass therefore repeats
 *   internally until stable (bounded), so a single call is idempotent.
 */
import type { BoardDocument, Element, ElementId, FrameElement, RegisteredFont } from '../model/types';
import { round2 } from '../model/ranges';
import { textLayoutFor, textPadding } from '../text/layout';
import { DETACH_FALLBACK } from '../tokens/references';
import { resolveTokens } from '../tokens/resolve';
import { tokenRefName } from '../tokens/validate';
import type { TokenCollection } from '../tokens/types';
import { resolveLayoutSpacing } from '../tokens/number-fields';
import { arrangeStack, breakLines, gridCells, isGrid, orderStackChildren, rowGapOf } from './stack';
import type { LayoutConfig } from './types';

/** Upper bound for the internal settle loop. */
const MAX_SETTLE_ROUNDS = 8;

type Axis = 'width' | 'height';
type Mode = 'fixed' | 'hug' | 'fill';
type TextElement = Extract<Element, { type: 'text' | 'sticky' | 'flowNode' }>;
type LayoutFrame = FrameElement & { layout: NonNullable<FrameElement['layout']> };

function isLayoutFrame(e: Element): e is LayoutFrame {
  return e.type === 'frame' && e.layout !== undefined;
}

function isTextBearing(e: Element): e is TextElement {
  return e.type === 'text' || e.type === 'sticky' || e.type === 'flowNode';
}

/** Round and normalise negative zero. */
function r2(v: number): number {
  return round2(v) + 0;
}

/** Clamps a hug or fill size to the element's `min*` / `max*` limits (a min above the max wins). */
function limit(e: Element, axis: Axis, v: number): number {
  const lo = axis === 'width' ? e.minWidth : e.minHeight;
  const hi = axis === 'width' ? e.maxWidth : e.maxHeight;
  let out = v;
  if (hi !== undefined && out > hi) out = hi;
  if (lo !== undefined && out < lo) out = lo;
  return out;
}

/**
 * Splits `space` among fill children, honouring each child's min/max: children whose share is
 * clamped keep the clamped size and the rest is re-split among the others.
 */
function distributeFill(items: readonly Element[], axis: Axis, space: number): Map<ElementId, number> {
  const out = new Map<ElementId, number>();
  let open = items.slice();
  let left = space;
  for (let round = 0; round <= items.length && open.length > 0; round++) {
    const share = Math.max(1, left / open.length);
    const clamped = open.filter((e) => limit(e, axis, share) !== share);
    if (clamped.length === 0) {
      for (const e of open) out.set(e.id, Math.max(1, r2(share)));
      return out;
    }
    for (const e of clamped) {
      const v = Math.max(1, r2(limit(e, axis, share)));
      out.set(e.id, v);
      left -= v;
    }
    open = open.filter((e) => !clamped.includes(e));
  }
  return out;
}

function settleOnce(
  elements: readonly Element[],
  tokens: TokenCollection | undefined,
  fonts: readonly RegisteredFont[],
): readonly Element[] {
  const resolvedTokens = tokens ? resolveTokens(tokens) : undefined;
  const byId = new Map<ElementId, Element>();
  const kids = new Map<ElementId, Element[]>();
  for (const e of elements) {
    byId.set(e.id, e);
    if (e.parentId !== undefined) {
      const list = kids.get(e.parentId);
      if (list) list.push(e);
      else kids.set(e.parentId, [e]);
    }
  }
  const work = new Map<ElementId, Element>();
  const cur = (id: ElementId): Element => work.get(id) ?? byId.get(id)!;

  const setGeom = (id: ElementId, g: Partial<Record<'x' | 'y' | 'width' | 'height', number>>): void => {
    const e = cur(id);
    let next: Element | undefined;
    for (const k of ['x', 'y', 'width', 'height'] as const) {
      const v = g[k];
      if (v !== undefined && v !== e[k]) next = { ...(next ?? e), [k]: v } as Element;
    }
    if (next) work.set(id, next);
  };

  /** Whether Layout_Frame `p` arranges its child `c`. User_Children of an instance are never arranged. */
  const arranges = (p: Element, c: Element): boolean =>
    c.type !== 'edge' &&
    c.ignoreLayout !== true &&
    !(p.type === 'frame' && p.instanceOf !== undefined && !c.id.startsWith(`${p.id}::`));

  /** The Layout_Frame that arranges `e`, if any. */
  const arrangingParent = (e: Element): LayoutFrame | undefined => {
    if (e.parentId === undefined) return undefined;
    const p = byId.get(e.parentId);
    return p !== undefined && isLayoutFrame(p) && arranges(p, e) ? p : undefined;
  };

  const arrangedKids = (f: Element): Element[] => (kids.get(f.id) ?? []).filter((c) => arranges(f, c));

  /** Effective sizing mode for this evaluation (stored `sizing` is never changed). */
  const mode = (e: Element, axis: Axis, parent: LayoutFrame | undefined): Mode => {
    let m: Mode = e.sizing?.[axis] ?? 'fixed';
    if (m === 'fill') {
      if (parent === undefined) return 'fixed';
      if (parent.sizing?.[axis] === 'hug') m = 'hug';
    }
    if (m === 'hug' && !isLayoutFrame(e) && !isTextBearing(e)) return 'fixed';
    return m;
  };

  /**
   * Hug a text element to its text on its effective hug axes, using the Renderer's own text layout
   * (font metrics, letter spacing, line height, paragraph spacing, max lines) plus the type's text padding.
   * A hug width never wraps; shrink-to-fit is ignored while hugging (the box follows the text instead).
   */
  const hugText = (e: TextElement, wMode: Mode, hMode: Mode): void => {
    if (wMode !== 'hug' && hMode !== 'hug') return;
    const c = cur(e.id) as TextElement;
    if (!(c.fontSize > 0)) return;
    const pad = textPadding(c.type);
    const family = resolveFamily(c.fontFamily);
    const spec = { ...c, textFit: undefined, textWrap: wMode !== 'hug' && c.textWrap === 'wrap' ? ('wrap' as const) : ('none' as const) };
    const out = textLayoutFor(c, spec, pad, family, fonts);
    const g: Partial<Record<Axis, number>> = {};
    if (wMode === 'hug') g.width = limit(c, 'width', Math.max(1, r2(out.widestLine + 2 * pad)));
    if (hMode === 'hug') g.height = limit(c, 'height', Math.max(1, r2(out.height + 2 * pad)));
    setGeom(e.id, g);
  };

  /** Font family with a Token_Reference resolved (a missing token falls back to sans-serif). */
  const resolveFamily = (family: string): string => {
    const name = tokenRefName(family);
    if (name === undefined) return family;
    return resolvedTokens?.fonts.get(name) ?? DETACH_FALLBACK.fonts;
  };

  const guard = new Set<ElementId>();

  /** Hug content size of Layout_Frame `f` along `axis` (children sizes already resolved). */
  const hugContent = (f: LayoutFrame, list: readonly Element[], axis: Axis, layout: LayoutConfig, mainIsHug: boolean): number => {
    if (list.length === 0) return 0;
    if (isGrid(layout)) {
      const cols = Math.min(layout.columns!, list.length);
      if (axis === 'width') return cols * Math.max(...list.map((k) => cur(k.id).width)) + layout.gap * (cols - 1);
      const { rows } = gridCells(layout.columns!, 0, layout.gap, list.length);
      return rows.reduce((s, row) => s + Math.max(...row.map((i) => cur(list[i]!.id).height)), 0) + rowGapOf(layout) * (rows.length - 1);
    }
    const horizontal = layout.direction === 'horizontal';
    const main = (axis === 'width') === horizontal;
    const sizes = list.map((k) => cur(k.id)[axis]);
    if (main) return sizes.reduce((s, v) => s + v, 0) + layout.gap * (sizes.length - 1);
    if (layout.wrap !== true || mainIsHug) return Math.max(...sizes);
    // Wrapping stack, cross axis: the lines at the frame's current main size.
    const mainDim: Axis = horizontal ? 'width' : 'height';
    const fc = cur(f.id);
    const innerMain = horizontal ? fc.width - layout.padding.left - layout.padding.right : fc.height - layout.padding.top - layout.padding.bottom;
    const ordered = orderStackChildren(list.map((k) => cur(k.id)), horizontal, true);
    const lines = breakLines(ordered.map((c) => c[mainDim]), innerMain, layout.gap, true);
    return lines.reduce((s, line) => s + Math.max(...line.map((i) => ordered[i]![axis])), 0) + rowGapOf(layout) * (lines.length - 1);
  };

  /** Bottom-up: resolve hug sizes of `e` and everything arranged beneath it. */
  const hugPass = (e0: Element, parent: LayoutFrame | undefined): void => {
    if (guard.has(e0.id)) return;
    guard.add(e0.id);
    const wMode = mode(e0, 'width', parent);
    const hMode = mode(e0, 'height', parent);
    if (isLayoutFrame(e0)) {
      const list = arrangedKids(e0);
      for (const k of list) hugPass(k, e0);
      const layout = resolveLayoutSpacing(e0.layout, tokens);
      const horizontal = layout.direction === 'horizontal';
      const mainIsHug = (horizontal ? wMode : hMode) === 'hug';
      const g: Partial<Record<Axis, number>> = {};
      // Main axis first: a wrapping stack's cross size depends on its main size.
      const axes: Axis[] = horizontal ? ['width', 'height'] : ['height', 'width'];
      for (const axis of axes) {
        if ((axis === 'width' ? wMode : hMode) !== 'hug') continue;
        const content = hugContent(e0, list, axis, layout, mainIsHug);
        const pad =
          axis === 'width' ? layout.padding.left + layout.padding.right : layout.padding.top + layout.padding.bottom;
        g[axis] = limit(e0, axis, Math.max(1, r2(content + pad)));
        setGeom(e0.id, g);
      }
    } else if (isTextBearing(e0)) {
      hugText(e0, wMode, hMode);
    }
    guard.delete(e0.id);
  };

  /** Shift every descendant of `id` (kept by absolute coordinates) by the same offset. */
  const shiftDescendants = (id: ElementId, dx: number, dy: number, seen: Set<ElementId>): void => {
    for (const c of kids.get(id) ?? []) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      const e = cur(c.id);
      setGeom(c.id, { x: r2(e.x + dx), y: r2(e.y + dy) });
      shiftDescendants(c.id, dx, dy, seen);
    }
  };

  const moveTo = (id: ElementId, x: number, y: number): void => {
    const e = cur(id);
    const dx = r2(x - e.x);
    const dy = r2(y - e.y);
    if (dx === 0 && dy === 0) return;
    setGeom(id, { x, y });
    shiftDescendants(id, dx, dy, new Set([id]));
  };

  /** Top-down: resolve fill sizes and positions of the children of Layout_Frame `fid`. */
  const placePass = (fid: ElementId, depthGuard: Set<ElementId>): void => {
    if (depthGuard.has(fid)) return;
    depthGuard.add(fid);
    const f = cur(fid) as LayoutFrame;
    const list = arrangedKids(f);
    if (list.length > 0) {
      const layout = resolveLayoutSpacing(f.layout, tokens);
      const horizontal = layout.direction === 'horizontal';
      const mainDim: Axis = horizontal ? 'width' : 'height';
      const crossDim: Axis = horizontal ? 'height' : 'width';
      const { top, right, bottom, left } = layout.padding;
      const innerMain = horizontal ? f.width - left - right : f.height - top - bottom;
      const innerCross = horizontal ? f.height - top - bottom : f.width - left - right;

      /** Wrapped text with a hug height depends on the width that was just resolved. */
      const rehugText = (id: ElementId): void => {
        const c = cur(id);
        if (isTextBearing(c) && c.textWrap === 'wrap') {
          const wm = mode(c, 'width', f);
          const hm = mode(c, 'height', f);
          if (hm === 'hug' && wm !== 'hug') hugText(c, wm, hm);
        }
      };
      const stretches = (k: Element): boolean => k.alignSelf === 'stretch' && mode(k, crossDim, f) !== 'hug';

      if (isGrid(layout)) {
        const innerWidth = f.width - left - right;
        const { colWidth, rows } = gridCells(layout.columns!, innerWidth, layout.gap, list.length);
        for (const k of list) {
          if (mode(k, 'width', f) === 'fill') setGeom(k.id, { width: Math.max(1, r2(limit(k, 'width', colWidth))) });
          rehugText(k.id);
        }
        // Row height: the tallest child that does not fill or stretch vertically.
        for (const row of rows) {
          const items = row.map((i) => list[i]!);
          const sized = items.filter((k) => mode(k, 'height', f) !== 'fill' && !stretches(k));
          if (sized.length === 0) continue;
          const rowHeight = Math.max(...sized.map((k) => cur(k.id).height));
          for (const k of items) {
            if (mode(k, 'height', f) === 'fill' || stretches(k)) setGeom(k.id, { height: Math.max(1, r2(limit(k, 'height', rowHeight))) });
          }
        }
      } else {
        const wrap = layout.wrap === true;
        const fillMain = list.filter((k) => mode(k, mainDim, f) === 'fill');
        if (wrap) {
          // In a wrapping stack a main-axis fill child takes a whole line.
          for (const k of fillMain) setGeom(k.id, { [mainDim]: Math.max(1, r2(limit(k, mainDim, innerMain))) });
        } else if (fillMain.length > 0) {
          const fixedMain = list
            .filter((k) => mode(k, mainDim, f) !== 'fill')
            .reduce((s, k) => s + cur(k.id)[mainDim], 0);
          const gaps = layout.gap * (list.length - 1);
          const shares = distributeFill(fillMain, mainDim, innerMain - fixedMain - gaps);
          for (const k of fillMain) setGeom(k.id, { [mainDim]: shares.get(k.id)! });
        }
        for (const k of list) {
          if (mode(k, crossDim, f) === 'fill') setGeom(k.id, { [crossDim]: Math.max(1, r2(limit(k, crossDim, innerCross))) });
          rehugText(k.id);
        }
        const stretched = list.filter((k) => stretches(k) && mode(k, crossDim, f) !== 'fill');
        if (stretched.length > 0) {
          if (!wrap) {
            for (const k of stretched) setGeom(k.id, { [crossDim]: Math.max(1, r2(limit(k, crossDim, innerCross))) });
          } else {
            // Stretch to the line's tallest non-stretching child.
            const ordered = orderStackChildren(list.map((k) => cur(k.id)), horizontal, true);
            const lines = breakLines(ordered.map((c) => c[mainDim]), innerMain, layout.gap, true);
            for (const line of lines) {
              const items = line.map((i) => ordered[i]!);
              const sized = items.filter((c) => !stretched.some((s) => s.id === c.id));
              const box = lines.length === 1 ? innerCross : sized.length > 0 ? Math.max(...sized.map((c) => c[crossDim])) : undefined;
              if (box === undefined) continue;
              for (const c of items) if (stretched.some((s) => s.id === c.id)) setGeom(c.id, { [crossDim]: Math.max(1, r2(limit(c, crossDim, box))) });
            }
          }
        }
      }

      const arranged = arrangeStack(
        { width: f.width, height: f.height, x: f.x, y: f.y, layout: f.layout, ...(tokens ? { tokens } : {}) },
        list.map((k) => {
          const c = cur(k.id);
          return { id: k.id, x: c.x, y: c.y, width: c.width, height: c.height, ...(c.alignSelf ? { alignSelf: c.alignSelf } : {}) };
        }),
      );
      for (const k of list) {
        const p = arranged.get(k.id);
        if (p) moveTo(k.id, p.x, p.y);
      }
      for (const k of list) if (isLayoutFrame(k)) placePass(k.id, depthGuard);
    }
    depthGuard.delete(fid);
  };

  const free = elements.filter((e) => arrangingParent(e) === undefined);
  for (const e of free) hugPass(e, undefined);
  for (const e of free) if (isLayoutFrame(e)) placePass(e.id, new Set());

  if (work.size === 0) return elements;
  return elements.map((e) => work.get(e.id) ?? e);
}

/**
 * Run the Layout_Pass. Returns the same `doc` reference and an empty `changedIds` when
 * nothing changes; otherwise a new document and the ids whose x, y, width, or height changed.
 */
export function runLayoutPass(doc: BoardDocument): { doc: BoardDocument; changedIds: ElementId[] } {
  if (!doc.elements.some((e) => isLayoutFrame(e) || (e.sizing !== undefined && isTextBearing(e)))) {
    return { doc, changedIds: [] };
  }
  let elements: readonly Element[] = doc.elements;
  for (let i = 0; i < MAX_SETTLE_ROUNDS; i++) {
    const next = settleOnce(elements, doc.tokens, doc.fonts ?? []);
    if (next === elements) break;
    elements = next;
  }
  if (elements === doc.elements) return { doc, changedIds: [] };
  const changedIds: ElementId[] = [];
  elements.forEach((e, i) => {
    const b = doc.elements[i]!;
    if (e.x !== b.x || e.y !== b.y || e.width !== b.width || e.height !== b.height) changedIds.push(e.id);
  });
  if (changedIds.length === 0) return { doc, changedIds };
  return { doc: { ...doc, elements: elements.slice() }, changedIds };
}
