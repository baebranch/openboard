/** Core model types. Pure TypeScript: no vscode or DOM imports. */
import type { Override } from '../components/types';
import type { LayoutSpec, Sizing } from '../layout/types';
import type { TokenCollection } from '../tokens/types';

export type ElementId = string;
export type AssetId = string;

export const ELEMENT_TYPES = [
  'rectangle',
  'ellipse',
  'diamond',
  'line',
  'arrow',
  'freehand',
  'text',
  'image',
  'frame',
  'sticky',
  'flowNode',
  'edge',
  'icon',
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export type Color = 'theme:default' | `#${string}` | `token:${string}`;
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type TextAlign = 'left' | 'center' | 'right';
export type ArrowHead = 'none' | 'arrow' | 'triangle' | 'circle' | 'diamond' | 'bar';
export type EdgeRouting = 'straight' | 'curved' | 'orthogonal';
export type FlowNodePreset =
  | 'startEnd'
  | 'process'
  | 'decision'
  | 'inputOutput'
  | 'database'
  | 'document'
  | 'annotation';
export type ImageAssetMime = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'image/svg+xml';
/** Font files registered with a board (schema version 3). Their Asset width and height are 0. */
export type FontAssetMime = 'font/ttf' | 'font/otf' | 'font/woff' | 'font/woff2';
export type AssetMime = ImageAssetMime | FontAssetMime;
export type ZOrderMode = 'front' | 'back' | 'forward' | 'backward';

/** Unknown properties preserved by the parser and re-emitted by the serializer. */
export type ExtraBag = Record<string, unknown>;

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
  extra?: ExtraBag;
}

export type GradientType = 'linear' | 'radial' | 'angular';
export type ShadowType = 'drop' | 'inner';
export type StrokeAlign = 'inside' | 'center' | 'outside';
export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion';

/** One gradient color stop. `offset` is 0..1; `color` is a literal hex color; `opacity` is 0..100 (default 100). */
export interface GradientStop {
  offset: number;
  color: string;
  opacity?: number;
}

/**
 * Gradient paint for a fill or stroke. `angle` (degrees, linear only) is 0 for left-to-right and 90 for
 * top-to-bottom. `center` (radial and angular) is the gradient origin as fractions of the element box
 * (default 0.5, 0.5). `angle` also rotates the start of an angular gradient.
 */
export interface Gradient {
  type: GradientType;
  angle?: number;
  center?: { x: number; y: number };
  stops: GradientStop[];
}

/** A drop or inner shadow. `opacity` is 0..100 (default 100) and multiplies any alpha in `color`. */
export interface Shadow {
  type: ShadowType;
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  opacity?: number;
}

export interface ElementStyle {
  fill: Color;
  stroke: Color;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  opacity: number;
  cornerRadius: number;
  /** Per-corner radii in top-left, top-right, bottom-right, bottom-left order; overrides `cornerRadius`. */
  cornerRadii?: readonly [number, number, number, number];
  /** Image drawn over the fill color. A dangling asset id is valid (renders the fill only). */
  imageFill?: { assetId: AssetId; fit: 'cover' | 'contain' | 'stretch' };
  /** Gradient painted over the fill color (linear, radial or angular). */
  fillGradient?: Gradient;
  /** Gradient used instead of the stroke color (angular falls back to its first stop). */
  strokeGradient?: Gradient;
  /** Drop and inner shadows, painted in array order (first is closest to the element). */
  shadows?: Shadow[];
  /** Stroke widths per side in top, right, bottom, left order; draws an inside border and overrides `strokeWidth`. */
  borderWidths?: readonly [number, number, number, number];
  /** Where the stroke sits relative to the outline; default `center`. */
  strokeAlign?: StrokeAlign;
  /** Custom dash and gap lengths; overrides the dashing implied by `strokeStyle`. */
  strokeDash?: readonly [number, number];
  /** Blend mode against what is beneath; default `normal`. */
  blendMode?: BlendMode;
  /** Gaussian blur of the whole element (CSS `blur()` radius, 0 to 250). */
  layerBlur?: number;
  /** Frosted glass: blurs what is behind the element inside its outline (CSS `blur()` radius, 0 to 250). */
  backgroundBlur?: number;
  extra?: ExtraBag;
}

export interface ElementBase {
  id: ElementId;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  parentId?: ElementId;
  locked?: boolean;
  groupId?: string;
  style: ElementStyle;
  /** Width and height sizing modes; absent means both `fixed`. */
  sizing?: Sizing;
  /** When true, a Layout_Frame parent does not arrange this element. */
  ignoreLayout?: boolean;
  /** Cross-axis alignment of this child in a Layout_Frame, overriding the frame's `crossAlign`. */
  alignSelf?: AlignSelf;
  /** Size limits applied by the Layout_Pass to hug and fill sizes. */
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
  /** How this child follows its (non-layout) parent Frame when the Frame is resized. */
  constraints?: Constraints;
  /** Numeric properties bound to number Tokens: flat property name -> `token:<name>`. */
  bindings?: Record<string, string>;
  /** Linked named styles; the style's properties are applied to this element. */
  styleRefs?: StyleRefs;
  extra?: ExtraBag;
}

export type AlignSelf = 'start' | 'center' | 'end' | 'stretch';
export type HorizontalConstraint = 'left' | 'right' | 'leftRight' | 'center' | 'scale';
export type VerticalConstraint = 'top' | 'bottom' | 'topBottom' | 'center' | 'scale';
export interface Constraints {
  horizontal: HorizontalConstraint;
  vertical: VerticalConstraint;
}

export type StyleKind = 'text' | 'effect' | 'color';

/** Slots an element links styles into: a text style, an effect style, and color styles for fill, stroke and text. */
export interface StyleRefs {
  text?: string;
  effect?: string;
  fill?: string;
  stroke?: string;
  textColor?: string;
}

/**
 * A named, reusable style (`BoardDocument.styles`). `props` holds the properties it sets:
 * - text: fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, paragraphSpacing, textTransform, textDecoration;
 * - effect: shadows, layerBlur, backgroundBlur;
 * - color: color (a color or Token_Reference) and/or gradient.
 */
export interface StyleDef {
  name: string;
  kind: StyleKind;
  description?: string;
  props: Record<string, unknown>;
  extra?: ExtraBag;
}

export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Line through the run. */
  strike?: boolean;
  /** Run color: a hex color or Token_Reference; overrides the element's text color for this run. */
  color?: string;
  /** Run weight (100 to 900, step 100); overrides the element's `fontWeight`. `bold` still means at least 700. */
  fontWeight?: number;
  extra?: ExtraBag;
}

export type TextTransform = 'none' | 'uppercase' | 'lowercase' | 'capitalize';
export type TextDecoration = 'none' | 'underline' | 'line-through';
export type TextFit = 'none' | 'shrink';

export interface TextProps {
  runs: TextRun[];
  fontFamily: string;
  fontSize: number;
  align: TextAlign;
  /** CSS font weight: integer 100 to 900 in steps of 100. */
  fontWeight?: number;
  /** Text color; same forms as `style.fill`. */
  textColor?: string;
  /** 'wrap' breaks lines at the element width; 'none' (default) breaks only at explicit newlines. */
  textWrap?: 'none' | 'wrap';
  /** Extra space after every character, in canvas units (-50 to 200); default 0. */
  letterSpacing?: number;
  /** Line height as a multiple of the font size (0.5 to 5); default 1.2. */
  lineHeight?: number;
  /** Extra space after each paragraph (explicit newline), in canvas units (0 to 1000); default 0. */
  paragraphSpacing?: number;
  /** Case transform applied when rendering and measuring; the stored text is unchanged. Default 'none'. */
  textTransform?: TextTransform;
  /** Decoration of the whole text; default 'none'. Runs can still underline or strike themselves. */
  textDecoration?: TextDecoration;
  /** Show at most this many lines (1 to 1000); the last shown line ends with an ellipsis when text is cut. */
  maxLines?: number;
  /** 'shrink' lowers the font size until the text fits the element box; default 'none'. */
  textFit?: TextFit;
  /** Gradient painted on the glyphs instead of the text color (runs with their own color keep it). */
  textGradient?: Gradient;
}

/**
 * A font file registered with a board (`BoardDocument.fonts`). The bytes are a board Asset with a font
 * MIME type; `metrics` are read from the file at registration so text measures with real advances.
 */
export interface RegisteredFont {
  family: string;
  /** 100 to 900, step 100. */
  weight: number;
  style: 'normal' | 'italic';
  assetId: AssetId;
  metrics?: { ascent: number; descent: number; lineGap: number; fallback: number; widths: number[] };
  extra?: ExtraBag;
}

export interface ImageProps {
  assetId: AssetId;
  crop?: { x: number; y: number; w: number; h: number; extra?: ExtraBag };
  alt?: string;
}

export interface FreehandPoint extends Point {
  p?: number;
  extra?: ExtraBag;
}

export interface FreehandProps {
  points: FreehandPoint[];
  baseWidth: number;
}

export interface FlowNodeProps extends TextProps {
  preset: FlowNodePreset;
}

export interface FrameProps {
  name: string;
  preset?: string;
  /** When true, descendants of this frame are clipped to its outline. */
  clipContent?: boolean;
  /** Presence makes this Frame a Layout_Frame that arranges its direct children. */
  /** Gap and padding may reference number Tokens (Req 11.15); the Layout_Pass resolves them. */
  layout?: LayoutSpec;
  /** 1..100 characters, trimmed. Presence marks this Frame a Component_Master. */
  component?: string;
  /** Id of a Component_Master Frame. Presence marks this Frame a Component_Instance. */
  instanceOf?: ElementId;
  /** Per-element overrides keyed by master child id; `''` is the instance root (size and style). */
  overrides?: Record<string, Override>;
}

export interface IconProps {
  /** 1..64 characters; a name outside the Icon_Set is valid and preserved. */
  name: string;
}

export interface EdgeProps {
  sourceId: ElementId;
  targetId: ElementId;
  routing: EdgeRouting;
  sourceArrow: ArrowHead;
  targetArrow: ArrowHead;
  label?: string;
}

export type ShapeElement = ElementBase & { type: 'rectangle' | 'ellipse' | 'diamond' | 'line' | 'arrow' };
export type FreehandElement = ElementBase & FreehandProps & { type: 'freehand' };
export type TextElement = ElementBase & TextProps & { type: 'text' };
export type StickyElement = ElementBase & TextProps & { type: 'sticky' };
export type ImageElement = ElementBase & ImageProps & { type: 'image' };
export type FrameElement = ElementBase & FrameProps & { type: 'frame' };
export type FlowNodeElement = ElementBase & FlowNodeProps & { type: 'flowNode' };
export type EdgeElement = ElementBase & EdgeProps & { type: 'edge' };
export type IconElement = ElementBase & IconProps & { type: 'icon' };

export type Element =
  | ShapeElement
  | FreehandElement
  | TextElement
  | StickyElement
  | ImageElement
  | FrameElement
  | FlowNodeElement
  | EdgeElement
  | IconElement;

export interface Asset {
  id: AssetId;
  mime: AssetMime;
  /** SHA-256 hex of the decoded bytes. */
  hash: string;
  width: number;
  height: number;
  /** Base64 payload. */
  data: string;
  extra?: ExtraBag;
}

export interface LibraryComponent {
  id: string;
  /** 1..100 characters. */
  name: string;
  elements: Element[];
  builtin?: boolean;
  /** Token values recorded when the entry was saved, for every Token it references (Req 11.13). */
  tokens?: TokenCollection;
  extra?: ExtraBag;
}

export interface BoardMeta {
  id: string;
  title?: string;
  createdAt?: string;
  modifiedAt?: string;
  generator?: string;
  extra?: ExtraBag;
}

export interface BoardSettings {
  grid?: { enabled: boolean; spacing: number; extra?: ExtraBag };
  minimap?: boolean;
  /** Token mode (schema version 2). Absent means `auto`. */
  activeMode?: 'light' | 'dark' | 'auto';
  extra?: ExtraBag;
}

export interface BoardDocument {
  schemaVersion: number;
  meta: BoardMeta;
  viewport: Viewport;
  /** Order is z-order, back to front. */
  elements: Element[];
  assets: Asset[];
  library: LibraryComponent[];
  settings?: BoardSettings;
  /** Design tokens (schema version 2). Values are literals, never Token_References. */
  tokens?: TokenCollection;
  /** Font files registered with the board (schema version 3); the bytes are Assets. */
  fonts?: RegisteredFont[];
  /** Named text, effect and color styles (schema version 3). */
  styles?: StyleDef[];
  extra?: ExtraBag;
}
