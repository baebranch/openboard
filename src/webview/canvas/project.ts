/**
 * Pure projection of a board document into ReactFlow nodes/edges (Req 3.1, 17.2).
 * Elements are culled to the viewport plus a 256 px margin; edge endpoints of visible edges are
 * always kept so ReactFlow can resolve them.
 */
import type { Node, Edge } from '@xyflow/react';
import { rotatedBounds, unionBounds } from '../../core/model/geometry';
import type { Asset, BoardDocument, BoardSettings, Bounds, Element, EdgeElement, FreehandPoint, Viewport } from '../../core/model/types';
import { backdropCandidates, hasTextBackdrop } from '../../core/export/backdrop';
import { CULL_MARGIN, cullRegion, cullToViewport } from '../../core/selection';
import { scanTokenReferences } from '../../core/tokens/references';
import type { ActiveMode, TokenCollection } from '../../core/tokens/types';

export interface ScreenSize {
  width: number;
  height: number;
}

export interface ViewportBounds {
  viewport: Viewport;
  screen: ScreenSize;
  /** Culling margin in screen pixels; defaults to `CULL_MARGIN`. */
  margin?: number;
}

/**
 * Margin, in screen pixels, the canvas projects around the view. It is wider than `CULL_MARGIN` so a pan
 * can move a few hundred pixels before the projection has to be rebuilt (see `projectionCovers`).
 */
export const PROJECTION_MARGIN = 768;

/**
 * True when a projection built for `projected` (with `PROJECTION_MARGIN`) still contains everything
 * `current` needs, i.e. everything within `CULL_MARGIN` of its view. While it holds, panning and
 * zooming in need no new projection.
 */
export function projectionCovers(projected: ViewportBounds, current: ViewportBounds): boolean {
  const have = cullRegion(projected.viewport, projected.screen, projected.margin ?? PROJECTION_MARGIN);
  const need = cullRegion(current.viewport, current.screen, CULL_MARGIN);
  return need.x >= have.x && need.y >= have.y && need.x + need.width <= have.x + have.width && need.y + need.height <= have.y + have.height;
}

/** Optimistic, gesture-time overrides for an element's geometry. Never written to the document. */
export type ElementPreview = Partial<Pick<Element, 'x' | 'y' | 'width' | 'height' | 'rotation'>> & { points?: FreehandPoint[] };

export interface ProjectOptions {
  selection?: ReadonlySet<string>;
  previews?: ReadonlyMap<string, ElementPreview>;
}

export interface ElementNodeData extends Record<string, unknown> {
  element: Element;
  assets: readonly Asset[];
  /** Document tokens, passed only to elements that reference one. */
  tokens?: TokenCollection;
  /** Stored token mode, passed with `tokens` (absent means auto). */
  activeMode?: ActiveMode;
  /** Ancestor frames (nearest first) plus component masters; present only when a clipping ancestor exists (Req 10.2, 24.8). */
  clipChain?: readonly Element[];
  /** Filled shapes beneath the element's text, topmost first; present only when there are any. */
  backdrop?: readonly Element[];
}

export interface ElementEdgeData extends Record<string, unknown> {
  element: EdgeElement;
  tokens?: TokenCollection;
  /** Stored token mode, passed with `tokens` (absent means auto). */
  activeMode?: ActiveMode;
  /** The edge's endpoint elements (for routing). */
  endpoints: readonly Element[];
}

export type ObNode = Node<ElementNodeData, 'ob'>;
export type ObEdge = Edge<ElementEdgeData, 'ob'>;

export interface ReactFlowProjection {
  nodes: ObNode[];
  edges: ObEdge[];
}

const NO_ASSETS: readonly Asset[] = [];

function withPreview(el: Element, previews: ProjectOptions['previews']): Element {
  const p = previews?.get(el.id);
  return p ? ({ ...el, ...p } as Element) : el;
}

// Elements are immutable snapshots with stable identity between edits, so per-element results are cached
// on the object. A projection then costs little for elements that did not change, and ReactFlow and
// `memo(ElementNode)` can see that an untouched node is the very same object as in the last projection.
const boundsCache = new WeakMap<Element, Bounds>();
const tokenRefCache = new WeakMap<Element, boolean>();
const nodeCache = new WeakMap<Element, ObNode>();
const edgeCache = new WeakMap<Element, ObEdge>();

function rotatedBoundsOf(el: Element): Bounds {
  let b = boundsCache.get(el);
  if (!b) {
    b = rotatedBounds(el);
    boundsCache.set(el, b);
  }
  return b;
}

function hasTokenRefs(el: Element): boolean {
  let has = tokenRefCache.get(el);
  if (has === undefined) {
    has = scanTokenReferences(el).length > 0;
    tokenRefCache.set(el, has);
  }
  return has;
}

function sameElements(a: readonly Element[] | undefined, b: readonly Element[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((x, i) => x === b[i]);
}

function sameNodeData(a: ElementNodeData, b: ElementNodeData): boolean {
  return (
    a.element === b.element &&
    a.assets === b.assets &&
    a.tokens === b.tokens &&
    a.activeMode === b.activeMode &&
    sameElements(a.clipChain, b.clipChain) &&
    sameElements(a.backdrop, b.backdrop)
  );
}

function sameEdgeData(a: ElementEdgeData, b: ElementEdgeData): boolean {
  return a.element === b.element && a.tokens === b.tokens && a.activeMode === b.activeMode && sameElements(a.endpoints, b.endpoints);
}

/**
 * Project the document. When `view` is given, only elements intersecting the viewport expanded by
 * the culling margin are projected (edges are kept when their endpoints' union is visible).
 */
export function toReactFlow(doc: Pick<BoardDocument, 'elements' | 'assets'> & { tokens?: TokenCollection; settings?: BoardSettings }, view?: ViewportBounds, options: ProjectOptions = {}): ReactFlowProjection {
  const selection = options.selection ?? new Set<string>();
  const previews = options.previews;
  const byId = new Map<string, Element>();
  for (const e of doc.elements) byId.set(e.id, withPreview(e, previews));
  // Tokens ride along only for elements that reference one, so unrelated nodes keep their data.
  const activeMode = doc.settings?.activeMode;
  const tokensFor = (el: Element): { tokens: TokenCollection; activeMode?: ActiveMode } | undefined =>
    doc.tokens && hasTokenRefs(el) ? { tokens: doc.tokens, ...(activeMode ? { activeMode } : {}) } : undefined;

  /** Ancestor chain the renderer needs to clip a node; absent when nothing clips it. */
  const clipData = (el: Element): { clipChain?: readonly Element[] } => {
    const chain: Element[] = [];
    let clips = false;
    const seen = new Set<string>([el.id]);
    let pid = el.parentId;
    while (pid !== undefined && !seen.has(pid)) {
      seen.add(pid);
      const p = byId.get(pid);
      if (!p) break;
      chain.push(p);
      if (p.type === 'frame') {
        const m = p.instanceOf !== undefined ? byId.get(p.instanceOf) : undefined;
        if (m) chain.push(m);
        if (p.clipContent === true || (m?.type === 'frame' && m.clipContent === true)) clips = true;
      }
      pid = p.parentId;
    }
    return clips ? { clipChain: chain } : {};
  };

  // What sits behind a node's text, so the renderer can keep it legible on light or dark canvases.
  let docOrder: Element[] | undefined; // built on first use: most boards have no text over shapes
  const backdropData = (el: Element, index: number): { backdrop?: readonly Element[] } => {
    if (!hasTextBackdrop(el)) return {};
    docOrder ??= doc.elements.map((e) => byId.get(e.id)!);
    const found = backdropCandidates(el, docOrder, byId, index);
    return found.length > 0 ? { backdrop: found } : {};
  };

  interface Entry {
    el: Element;
    x: number;
    y: number;
    width: number;
    height: number;
  }
  const entry = (el: Element, b: Bounds): Entry => ({ el, ...b });

  const nodeEntries: Entry[] = [];
  const edgeEntries: Entry[] = [];
  for (const el of byId.values()) {
    if (el.type === 'edge') {
      const a = byId.get(el.sourceId);
      const b = byId.get(el.targetId);
      if (!a || !b || a.type === 'edge' || b.type === 'edge') continue; // dangling edge: not drawn
      const u = unionBounds([rotatedBoundsOf(a), rotatedBoundsOf(b)]);
      if (u) edgeEntries.push(entry(el, u));
    } else {
      nodeEntries.push(entry(el, rotatedBoundsOf(el)));
    }
  }

  const visibleNodes = view ? cullToViewport(nodeEntries, view.viewport, view.screen, view.margin) : nodeEntries;
  const visibleEdges = view ? cullToViewport(edgeEntries, view.viewport, view.screen, view.margin) : edgeEntries;

  const nodeIds = new Set(visibleNodes.map((n) => n.el.id));
  const needed = new Set<string>();
  for (const e of visibleEdges) {
    const edge = e.el as EdgeElement;
    for (const id of [edge.sourceId, edge.targetId]) if (!nodeIds.has(id)) needed.add(id);
  }

  // Keep document (z) order: walk the document and keep visible or required elements.
  const nodes: ObNode[] = [];
  for (let index = 0; index < doc.elements.length; index++) {
    const src = doc.elements[index]!;
    if (src.type === 'edge') continue;
    if (!nodeIds.has(src.id) && !needed.has(src.id)) continue;
    const el = byId.get(src.id)!;
    const node: ObNode = {
      id: el.id,
      type: 'ob',
      position: { x: el.x, y: el.y },
      width: el.width,
      height: el.height,
      draggable: !el.locked,
      selectable: !el.locked,
      selected: selection.has(el.id),
      // Each node is its own stacking context, so blending against other nodes is set on the node wrapper.
      ...(el.style?.blendMode && el.style.blendMode !== 'normal' ? { style: { mixBlendMode: el.style.blendMode } } : {}),
      data: { element: el, assets: el.type === 'image' || el.style?.imageFill ? doc.assets : NO_ASSETS, ...tokensFor(el), ...clipData(el), ...backdropData(el, index) },
    };
    // Everything else on the node derives from `el`, so an unchanged element, selection flag and data
    // means the node from the last projection is still exact: reuse it so nothing downstream re-renders.
    const prev = nodeCache.get(el);
    if (prev && prev.selected === node.selected && sameNodeData(prev.data, node.data)) {
      nodes.push(prev);
    } else {
      nodeCache.set(el, node);
      nodes.push(node);
    }
  }

  const edgeIds = new Set(visibleEdges.map((e) => e.el.id));
  const edges: ObEdge[] = [];
  for (const src of doc.elements) {
    if (src.type !== 'edge' || !edgeIds.has(src.id)) continue;
    const el = byId.get(src.id) as EdgeElement;
    const a = byId.get(el.sourceId)!;
    const b = byId.get(el.targetId)!;
    const edge: ObEdge = {
      id: el.id,
      type: 'ob',
      source: el.sourceId,
      target: el.targetId,
      selected: selection.has(el.id),
      focusable: false,
      data: { element: el, endpoints: a === b ? [a] : [a, b], ...tokensFor(el) },
    };
    const prev = edgeCache.get(el);
    if (prev && prev.selected === edge.selected && prev.source === edge.source && prev.target === edge.target && sameEdgeData(prev.data!, edge.data!)) {
      edges.push(prev);
    } else {
      edgeCache.set(el, edge);
      edges.push(edge);
    }
  }
  return { nodes, edges };
}
