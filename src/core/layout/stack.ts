/**
 * Pure single-frame Auto Layout arrangement: stacks (single line or wrapping) and grids.
 * No vscode or DOM imports.
 *
 * Callers resolve hug/fill sizes first; these functions only compute positions.
 * Rotation is never read: layout uses unrotated bounds.
 */

import type { ElementId } from '../model/types';
import { round2 } from '../model/ranges';
import type { TokenCollection } from '../tokens/types';
import { resolveLayoutSpacing } from '../tokens/number-fields';
import type { CrossAxisAlign, LayoutConfig, LayoutSpec } from './types';

export type AlignSelf = CrossAxisAlign | 'stretch';

export interface StackChildInput {
  id: ElementId;
  /** Current position, used only to order stack children along the main axis. */
  x: number;
  y: number;
  /** Already-resolved size. */
  width: number;
  height: number;
  ignoreLayout?: boolean;
  /** Overrides the frame's cross-axis alignment for this child (`stretch` aligns to start; the caller sizes it). */
  alignSelf?: AlignSelf;
}

export interface StackFrameInput {
  width: number;
  height: number;
  /** Frame origin in document coordinates. Defaults to 0 (offsets relative to the frame). */
  x?: number;
  y?: number;
  layout: LayoutSpec;
  /** Resolves Token_References in gap and padding (Req 11.15). */
  tokens?: TokenCollection;
}

/** Round to 2 decimals and normalise negative zero. */
function r2(value: number): number {
  return round2(value) + 0;
}

/**
 * Where a new child of `parent` goes when the caller gives no position, so it is appended: a stack
 * orders children by position, so the point lies past the existing children on the main axis (a
 * wrapping stack: past the last line, which starts a new line at the end). Undefined when `parent` is
 * not a stack Layout_Frame; grids place children in z-order, so any position appends there.
 */
export function stackAppendPoint(
  parent: { id: ElementId; type: string; x: number; y: number; layout?: LayoutSpec },
  elements: readonly { parentId?: ElementId; type: string; x: number; y: number; width: number; height: number; ignoreLayout?: boolean }[],
): { x: number; y: number } | undefined {
  const layout = parent.layout;
  if (parent.type !== 'frame' || layout === undefined || isGrid(layout)) return undefined;
  const horizontal = layout.direction === 'horizontal';
  const kids = elements.filter((e) => e.parentId === parent.id && e.type !== 'edge' && e.ignoreLayout !== true);
  if (kids.length === 0) return { x: parent.x, y: parent.y };
  if (layout.wrap === true) {
    const crossEnd = Math.max(...kids.map((e) => (horizontal ? e.y + e.height : e.x + e.width)));
    return horizontal ? { x: parent.x, y: r2(crossEnd + 1) } : { x: r2(crossEnd + 1), y: parent.y };
  }
  const mainEnd = Math.max(...kids.map((e) => (horizontal ? e.x + e.width : e.y + e.height)));
  return horizontal ? { x: r2(mainEnd + 1), y: parent.y } : { x: parent.x, y: r2(mainEnd + 1) };
}

/** Gap between wrapped lines or grid rows. */
export function rowGapOf(layout: LayoutConfig): number {
  return layout.rowGap ?? layout.gap;
}

/** True when the layout is a grid with a column count. */
export function isGrid(layout: Pick<LayoutConfig, 'mode' | 'columns'>): boolean {
  return layout.mode === 'grid' && layout.columns !== undefined && layout.columns >= 1;
}

/**
 * Splits children (by main-axis size, in order) into lines that fit `innerMain`. Without `wrap`
 * everything is one line. A child larger than the line still gets a line of its own.
 */
export function breakLines(mainSizes: readonly number[], innerMain: number, gap: number, wrap: boolean): number[][] {
  if (mainSizes.length === 0) return [];
  if (!wrap) return [mainSizes.map((_, i) => i)];
  const lines: number[][] = [];
  let line: number[] = [];
  let used = 0;
  mainSizes.forEach((size, i) => {
    const next = line.length === 0 ? size : used + gap + size;
    if (line.length > 0 && next > innerMain + 1e-6) {
      lines.push(line);
      line = [i];
      used = size;
    } else {
      line.push(i);
      used = next;
    }
  });
  if (line.length > 0) lines.push(line);
  return lines;
}

/**
 * Stack children in arrangement order: by main-axis start (leading edge), ties by input (z) order.
 * Children that share a start, such as the parts of a component created at one point, therefore keep
 * their creation order whatever their sizes. A wrapping stack reads in visual order instead: children
 * are grouped into lines by overlapping cross-axis ranges, lines are ordered along the cross axis and
 * children within a line by main-axis start. Once arranged, the groups are exactly the lines, so the
 * order (and the layout) is stable.
 */
export function orderStackChildren<T extends Pick<StackChildInput, 'x' | 'y' | 'width' | 'height' | 'ignoreLayout'>>(
  children: readonly T[],
  horizontal: boolean,
  wrap = false,
): T[] {
  const items = children
    .filter((c) => !c.ignoreLayout)
    .map((c, index) => ({
      c,
      index,
      main: horizontal ? c.x : c.y,
      start: horizontal ? c.y : c.x,
      end: horizontal ? c.y + c.height : c.x + c.width,
    }));
  const byMain = (a: (typeof items)[number], b: (typeof items)[number]): number => a.main - b.main || a.index - b.index;
  if (!wrap) return items.sort(byMain).map((e) => e.c);
  const lines: { end: number; members: typeof items }[] = [];
  for (const it of [...items].sort((a, b) => a.start - b.start || a.index - b.index)) {
    const line = lines[lines.length - 1];
    if (line && it.start < line.end - 1e-6) {
      line.members.push(it);
      line.end = Math.max(line.end, it.end);
    } else lines.push({ end: it.end, members: [it] });
  }
  return lines.flatMap((l) => l.members.sort(byMain).map((e) => e.c));
}

/** Grid geometry: column count actually used, column width, and the row index list. */
export function gridCells(columns: number, innerWidth: number, gap: number, n: number): { cols: number; colWidth: number; rows: number[][] } {
  const cols = Math.max(1, Math.min(columns, Math.max(1, n)));
  const colWidth = Math.max(1, (innerWidth - gap * (columns - 1)) / columns);
  const rows: number[][] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / columns);
    (rows[r] ??= []).push(i);
  }
  return { cols, colWidth, rows };
}

/**
 * Compute child positions for a Layout_Frame (stack or grid).
 * Children with `ignoreLayout` are omitted from the result.
 */
export function arrangeStack(
  frame: StackFrameInput,
  children: readonly StackChildInput[],
): Map<ElementId, { x: number; y: number }> {
  const layout = resolveLayoutSpacing(frame.layout, frame.tokens);
  if (isGrid(layout)) return arrangeGrid(frame, layout, children);
  const out = new Map<ElementId, { x: number; y: number }>();
  const horizontal = layout.direction === 'horizontal';
  const { top, right, bottom, left } = layout.padding;

  const originX = frame.x ?? 0;
  const originY = frame.y ?? 0;

  const mainStart = (horizontal ? left : top) + (horizontal ? originX : originY);
  const crossStart = (horizontal ? top : left) + (horizontal ? originY : originX);
  const innerMain = horizontal ? frame.width - left - right : frame.height - top - bottom;
  const innerCross = horizontal ? frame.height - top - bottom : frame.width - left - right;

  const mainSize = (c: StackChildInput): number => (horizontal ? c.width : c.height);
  const crossSize = (c: StackChildInput): number => (horizontal ? c.height : c.width);

  const wrap = layout.wrap === true;
  const ordered = orderStackChildren(children, horizontal, wrap);
  if (ordered.length === 0) return out;

  const gap = layout.gap;
  const lines = breakLines(ordered.map(mainSize), innerMain, gap, wrap);
  const lineCross = lines.map((line) => Math.max(...line.map((i) => crossSize(ordered[i]!))));
  // A single line spans the whole inner cross size; wrapped lines take their tallest child.
  const lineBox = (li: number): number => (lines.length === 1 ? innerCross : lineCross[li]!);

  let crossCursor = crossStart;
  lines.forEach((line, li) => {
    const items = line.map((i) => ordered[i]!);
    const n = items.length;
    const total = items.reduce((s, c) => s + mainSize(c), 0);
    const run = total + gap * (n - 1);
    const overflow = run > innerMain;
    let offset = 0;
    let step = gap;
    if (!overflow) {
      switch (layout.mainAlign) {
        case 'center':
          offset = (innerMain - run) / 2;
          break;
        case 'end':
          offset = innerMain - run;
          break;
        case 'spaceBetween':
          if (n > 1) step = (innerMain - total) / (n - 1);
          break;
        default:
          break;
      }
    }
    let cursor = mainStart + offset;
    const box = lineBox(li);
    for (const c of items) {
      const align = c.alignSelf === undefined || c.alignSelf === 'stretch' ? (c.alignSelf === 'stretch' ? 'start' : layout.crossAlign) : c.alignSelf;
      const free = box - crossSize(c);
      const crossOffset = align === 'center' ? free / 2 : align === 'end' ? free : 0;
      const cross = crossCursor + crossOffset;
      out.set(c.id, horizontal ? { x: r2(cursor), y: r2(cross) } : { x: r2(cross), y: r2(cursor) });
      cursor += mainSize(c) + step;
    }
    crossCursor += box + rowGapOf(layout);
  });
  return out;
}

/**
 * Grid placement: `columns` equal columns separated by `gap`, rows separated by `rowGap`. Children
 * fill cells left to right, top to bottom, in input (z) order. Within a cell, `mainAlign` places a
 * child horizontally (start, center, end; spaceBetween acts as start) and `crossAlign` / `alignSelf`
 * vertically inside the row, whose height is its tallest child.
 */
function arrangeGrid(
  frame: StackFrameInput,
  layout: LayoutConfig,
  children: readonly StackChildInput[],
): Map<ElementId, { x: number; y: number }> {
  const out = new Map<ElementId, { x: number; y: number }>();
  const list = children.filter((c) => !c.ignoreLayout);
  if (list.length === 0) return out;
  const { top, right, left } = layout.padding;
  const originX = (frame.x ?? 0) + left;
  const originY = (frame.y ?? 0) + top;
  const innerWidth = frame.width - left - right;
  const { colWidth, rows } = gridCells(layout.columns!, innerWidth, layout.gap, list.length);
  let y = originY;
  for (const row of rows) {
    const items = row.map((i) => list[i]!);
    const rowHeight = Math.max(...items.map((c) => c.height));
    items.forEach((c, col) => {
      const cellX = originX + col * (colWidth + layout.gap);
      const freeX = colWidth - c.width;
      const dx = layout.mainAlign === 'center' ? freeX / 2 : layout.mainAlign === 'end' ? freeX : 0;
      const align = c.alignSelf === undefined ? layout.crossAlign : c.alignSelf === 'stretch' ? 'start' : c.alignSelf;
      const freeY = rowHeight - c.height;
      const dy = align === 'center' ? freeY / 2 : align === 'end' ? freeY : 0;
      out.set(c.id, { x: r2(cellX + dx), y: r2(y + dy) });
    });
    y += rowHeight + rowGapOf(layout);
  }
  return out;
}
