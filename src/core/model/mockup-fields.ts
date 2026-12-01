/**
 * Field Registry: the single place every Mockup_Field's name and location is declared.
 * Consumed by the parser's known-key lists and the element tools' key lists so they stay in lockstep.
 */
import type { ElementType } from './types';

export type FieldLocation = 'base' | 'style' | 'type';

export interface MockupFieldSpec {
  readonly name: string;
  readonly location: FieldLocation;
  /** Element types this field applies to; undefined = every type that has `location`'s bag. */
  readonly appliesTo?: readonly ElementType[];
  /** True once this field makes a document require Schema_Version 2. */
  readonly schemaV2: boolean;
  /** True when this field makes a document require Schema_Version 3 (visual effects). Implies schemaV2. */
  readonly schemaV3?: boolean;
  /** Non-empty human-readable description of the field. */
  readonly description: string;
  /** Non-empty value type summary (e.g. 'number', 'string'). */
  readonly valueType: string;
}

/** Closed shapes and containers that can carry shadows, gradients and stroke alignment. */
const SURFACE_TYPES: readonly ElementType[] = ['rectangle', 'ellipse', 'diamond', 'frame', 'sticky', 'flowNode'];
/** Types that hold rich text. */
const TEXT_TYPES: readonly ElementType[] = ['text', 'sticky', 'flowNode'];

export const MOCKUP_FIELD_SPECS: readonly MockupFieldSpec[] = [
  {
    name: 'cornerRadii',
    location: 'style',
    appliesTo: ['rectangle', 'frame', 'sticky', 'flowNode', 'image'],
    schemaV2: false,
    description:
      'Per-corner radii in top-left, top-right, bottom-right, bottom-left order. Overrides cornerRadius; each value is 0 to half the shorter side.',
    valueType: '[number, number, number, number]',
  },
  {
    name: 'imageFill',
    location: 'style',
    appliesTo: ['rectangle', 'ellipse', 'diamond', 'frame', 'sticky', 'flowNode'],
    schemaV2: false,
    description:
      'Image fill: { assetId, fit } where fit is "cover", "contain" or "stretch". The image is drawn over the fill color; a missing asset renders the fill only.',
    valueType: "{ assetId: string, fit: 'cover' | 'contain' | 'stretch' }",
  },
  {
    name: 'shadows',
    location: 'style',
    appliesTo: SURFACE_TYPES,
    schemaV2: true,
    schemaV3: true,
    description:
      'Up to 8 shadows painted in array order: { type: "drop" | "inner", x, y, blur, spread, color, opacity? }. x and y are -1000 to 1000, blur 0 to 500, spread -500 to 500, color a hex color (#rrggbb or #rrggbbaa), opacity 0 to 100 (default 100). Set null to remove.',
    valueType: "Array<{ type: 'drop' | 'inner', x: number, y: number, blur: number, spread: number, color: string, opacity?: number }>",
  },
  {
    name: 'fillGradient',
    location: 'style',
    appliesTo: SURFACE_TYPES,
    schemaV2: true,
    schemaV3: true,
    description:
      'Gradient fill painted over the fill color: { type: "linear" | "radial" | "angular", angle?, center?: { x, y }, stops: [{ offset, color, opacity? }] } with 2 to 16 stops. offset is 0 to 1, color a hex color, opacity 0 to 100. angle is in degrees (0 = left to right, 90 = top to bottom); center is a 0 to 1 fraction of the box (default 0.5, 0.5). Set null to remove.',
    valueType: "{ type: 'linear' | 'radial' | 'angular', angle?: number, center?: { x: number, y: number }, stops: Array<{ offset: number, color: string, opacity?: number }> }",
  },
  {
    name: 'strokeGradient',
    location: 'style',
    appliesTo: [...SURFACE_TYPES, 'line', 'arrow'],
    schemaV2: true,
    schemaV3: true,
    description:
      'Gradient used instead of the stroke color; same shape as fillGradient. An angular stroke gradient renders as its first stop color. Set null to remove.',
    valueType: "{ type: 'linear' | 'radial' | 'angular', angle?: number, center?: { x: number, y: number }, stops: Array<{ offset: number, color: string, opacity?: number }> }",
  },
  {
    name: 'borderWidths',
    location: 'style',
    appliesTo: ['rectangle', 'frame', 'sticky', 'flowNode'],
    schemaV2: true,
    schemaV3: true,
    description:
      'Per-side border widths in top, right, bottom, left order (each 0 to 100). Draws an inside border in the stroke color and overrides strokeWidth, strokeAlign and dashes. Follows the corner radii. Set null to remove.',
    valueType: '[number, number, number, number]',
  },
  {
    name: 'strokeAlign',
    location: 'style',
    appliesTo: SURFACE_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Where the stroke sits on the outline: "inside", "center" (default) or "outside". Set null to remove.',
    valueType: "'inside' | 'center' | 'outside'",
  },
  {
    name: 'strokeDash',
    location: 'style',
    appliesTo: [...SURFACE_TYPES, 'line', 'arrow', 'icon', 'edge'],
    schemaV2: true,
    schemaV3: true,
    description: 'Custom dash and gap lengths [dash, gap] (each 0 to 1000); overrides the pattern implied by strokeStyle. Set null to remove.',
    valueType: '[number, number]',
  },
  {
    name: 'blendMode',
    location: 'style',
    schemaV2: true,
    schemaV3: true,
    description:
      'Blend mode against what is beneath: normal, multiply, screen, overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference or exclusion. Set null to remove.',
    valueType: 'string (blend mode)',
  },
  {
    name: 'layerBlur',
    location: 'style',
    schemaV2: true,
    schemaV3: true,
    description: 'Blurs the whole element: a CSS blur radius from 0 to 250 (0 is no blur). Set null to remove.',
    valueType: 'number (0 to 250)',
  },
  {
    name: 'backgroundBlur',
    location: 'style',
    appliesTo: SURFACE_TYPES,
    schemaV2: true,
    schemaV3: true,
    description:
      'Frosted glass: blurs whatever is behind the element, inside its outline, with a CSS blur radius from 0 to 250. Combine with a translucent fill (for example #ffffff99). Set null to remove.',
    valueType: 'number (0 to 250)',
  },
  {
    name: 'fontWeight',
    location: 'type',
    appliesTo: ['text', 'sticky', 'flowNode'],
    schemaV2: false,
    description: 'Font weight: an integer from 100 to 900 in steps of 100.',
    valueType: 'integer (100 to 900, step 100)',
  },
  {
    name: 'textColor',
    location: 'type',
    appliesTo: ['text', 'sticky', 'flowNode'],
    schemaV2: false,
    description: 'Text color: "theme:default" or a hex color, the same forms as style.fill.',
    valueType: 'color string',
  },
  {
    name: 'textWrap',
    location: 'type',
    appliesTo: ['text', 'sticky', 'flowNode'],
    schemaV2: false,
    description: 'Text wrapping: "wrap" breaks lines at the element width; "none" (default) breaks only at newlines.',
    valueType: "'none' | 'wrap'",
  },
  {
    name: 'letterSpacing',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Extra space after every character, in canvas units, from -50 to 200 (default 0). Set null to remove.',
    valueType: 'number (-50 to 200)',
  },
  {
    name: 'lineHeight',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Line height as a multiple of the font size, from 0.5 to 5 (default 1.2). Set null to remove.',
    valueType: 'number (0.5 to 5)',
  },
  {
    name: 'paragraphSpacing',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Extra space after each paragraph (explicit newline), in canvas units, from 0 to 1000 (default 0). Set null to remove.',
    valueType: 'number (0 to 1000)',
  },
  {
    name: 'textTransform',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Case shown and measured: "none" (default), "uppercase", "lowercase" or "capitalize". The stored text is unchanged. Set null to remove.',
    valueType: "'none' | 'uppercase' | 'lowercase' | 'capitalize'",
  },
  {
    name: 'textDecoration',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Decoration of the whole text: "none" (default), "underline" or "line-through". Runs can also set underline or strike themselves. Set null to remove.',
    valueType: "'none' | 'underline' | 'line-through'",
  },
  {
    name: 'maxLines',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Show at most this many lines (integer 1 to 1000). When the text is longer, the last shown line ends with an ellipsis (…). Set null to remove.',
    valueType: 'integer (1 to 1000)',
  },
  {
    name: 'textFit',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: '"shrink" lowers the rendered font size (down to 1) until the text fits the element box; "none" (default) keeps fontSize. The stored fontSize is unchanged. Set null to remove.',
    valueType: "'none' | 'shrink'",
  },
  {
    name: 'textGradient',
    location: 'type',
    appliesTo: TEXT_TYPES,
    schemaV2: true,
    schemaV3: true,
    description: 'Gradient text: the same shape as style.fillGradient (linear, radial or angular; angular renders as linear along its angle). Runs with their own color keep it. Set null to remove.',
    valueType: "{ type: 'linear' | 'radial' | 'angular', angle?: number, center?: { x: number, y: number }, stops: Array<{ offset: number, color: string, opacity?: number }> }",
  },
  {
    name: 'clipContent',
    location: 'type',
    appliesTo: ['frame'],
    schemaV2: false,
    description: 'When true, the frame clips its descendants to its own outline; default false.',
    valueType: 'boolean',
  },
  {
    name: 'layout',
    location: 'type',
    appliesTo: ['frame'],
    schemaV2: true,
    description:
      'Makes the frame a Layout_Frame that stacks its direct children: { direction, gap, padding, mainAlign, crossAlign }. direction is "horizontal" or "vertical"; gap and each padding side (top, right, bottom, left) are 0 to 1000, or "token:<name>" to use a number Token (a missing Token counts as 0); mainAlign is "start", "center", "end" or "spaceBetween"; crossAlign is "start", "center" or "end". Set null to remove.',
    valueType:
      "{ direction: 'horizontal' | 'vertical', gap: number | `token:${string}`, padding: { top, right, bottom, left: number | `token:${string}` }, mainAlign: 'start' | 'center' | 'end' | 'spaceBetween', crossAlign: 'start' | 'center' | 'end' }",
  },
  {
    name: 'sizing',
    location: 'base',
    schemaV2: true,
    description:
      'Per-axis sizing mode: { width, height }, each "fixed" (default), "hug" (fit content) or "fill" (share remaining space in a layout parent). Set null to remove.',
    valueType: "{ width: 'fixed' | 'hug' | 'fill', height: 'fixed' | 'hug' | 'fill' }",
  },
  {
    name: 'ignoreLayout',
    location: 'base',
    schemaV2: true,
    description: 'When true, a layout parent does not arrange this element; it keeps its own position. Set null to remove.',
    valueType: 'boolean',
  },
  {
    name: 'alignSelf',
    location: 'base',
    schemaV2: true,
    schemaV3: true,
    description:
      'Cross-axis alignment of this child in a layout frame: "start", "center", "end" or "stretch" (fill the cross axis), overriding the frame crossAlign. Set null to remove.',
    valueType: "'start' | 'center' | 'end' | 'stretch'",
  },
  ...(['minWidth', 'maxWidth', 'minHeight', 'maxHeight'] as const).map(
    (name): MockupFieldSpec => ({
      name,
      location: 'base',
      schemaV2: true,
      schemaV3: true,
      description: `${name.startsWith('min') ? 'Smallest' : 'Largest'} ${name.endsWith('Width') ? 'width' : 'height'} the layout gives this element when it hugs or fills (1 to 100000). Set null to remove.`,
      valueType: 'number',
    }),
  ),
  {
    name: 'constraints',
    location: 'base',
    schemaV2: true,
    schemaV3: true,
    description:
      'How this element follows its parent frame (one without layout) when the frame is resized: { horizontal: "left" | "right" | "leftRight" | "center" | "scale", vertical: "top" | "bottom" | "topBottom" | "center" | "scale" }. "leftRight"/"topBottom" stretch with the frame. Set null to remove.',
    valueType: "{ horizontal: 'left' | 'right' | 'leftRight' | 'center' | 'scale', vertical: 'top' | 'bottom' | 'topBottom' | 'center' | 'scale' }",
  },
  {
    name: 'bindings',
    location: 'base',
    schemaV2: true,
    schemaV3: true,
    description:
      'Binds numeric properties to numbers tokens: { property: "token:<name>" } for cornerRadius, strokeWidth, opacity, layerBlur, backgroundBlur and, on text, fontSize, letterSpacing, lineHeight, paragraphSpacing, maxLines. The property follows the token value (clamped to its range); a null entry removes that binding; null removes all.',
    valueType: 'Record<string, `token:${string}`>',
  },
  {
    name: 'styleRefs',
    location: 'base',
    schemaV2: true,
    schemaV3: true,
    description:
      'Links named styles: { text?, effect?, fill?, stroke?, textColor? }, each a style name (text style, effect style, or color style for fill/stroke/textColor). While linked, the style properties are applied and follow style.update; setting one of those properties directly unlinks that slot. A null entry unlinks a slot; null removes all.',
    valueType: '{ text?: string, effect?: string, fill?: string, stroke?: string, textColor?: string }',
  },
  {
    name: 'component',
    location: 'type',
    appliesTo: ['frame'],
    schemaV2: true,
    description: 'Marks the frame as a Component_Master with this name (1 to 100 characters, unique). Mutually exclusive with instanceOf.',
    valueType: 'string',
  },
  {
    name: 'instanceOf',
    location: 'type',
    appliesTo: ['frame'],
    schemaV2: true,
    description: 'Id of a Component_Master frame; marks this frame a Component_Instance whose children are derived from the master.',
    valueType: 'string (element id)',
  },
  {
    name: 'overrides',
    location: 'type',
    appliesTo: ['frame'],
    schemaV2: true,
    description:
      'Component_Instance overrides keyed by master child id (key "" is the instance root size). Each value may set text, fill, stroke, textColor, fontWeight, imageFill, icon, opacity, visible (false hides a child and its descendants), and for the root width, height, fill, stroke, opacity and imageFill.',
    valueType: 'Record<string, { text?, fill?, stroke?, textColor?, fontWeight?, imageFill?, icon?, opacity?, visible?, width?, height? }>',
  },
  {
    name: 'name',
    location: 'type',
    appliesTo: ['icon'],
    schemaV2: true,
    description: 'Icon name, 1 to 64 characters. A name outside the built-in Icon_Set renders a placeholder glyph and is preserved.',
    valueType: 'string (1 to 64 characters)',
  },
];

/** A Mockup_Field stored at the top level of the board document rather than on an element. */
export interface DocumentFieldSpec {
  readonly name: string;
  readonly schemaV2: boolean;
  readonly description: string;
  readonly valueType: string;
}

export const DOCUMENT_FIELD_SPECS: readonly DocumentFieldSpec[] = [
  {
    name: 'tokens',
    schemaV2: true,
    description:
      'Design tokens: { colors, fonts, numbers }, each a map of token name to literal value (at most 500 per category). Color fields and fontFamily reference a token as "token:<name>"; layout gap and padding sides may reference a number token the same way.',
    valueType: '{ colors?: Record<string, string>, fonts?: Record<string, string>, numbers?: Record<string, number> }',
  },
  {
    name: 'fonts',
    schemaV2: true,
    description:
      'Font files registered with the board: [{ family, weight, style, assetId, metrics? }]. The bytes are a board Asset with a font MIME type (font/ttf, font/otf, font/woff, font/woff2); register files with font.register rather than by hand.',
    valueType: "Array<{ family: string, weight: number, style: 'normal' | 'italic', assetId: string, metrics?: object }>",
  },
  {
    name: 'styles',
    schemaV2: true,
    description:
      'Named styles: [{ name, kind: "text" | "effect" | "color", description?, props }]. Manage them with style.create, style.update, style.delete and style.apply; elements link them through styleRefs.',
    valueType: "Array<{ name: string, kind: 'text' | 'effect' | 'color', description?: string, props: object }>",
  },
];

/** Names of registered top-level document fields. */
export function documentFields(): readonly string[] {
  return DOCUMENT_FIELD_SPECS.map((spec) => spec.name);
}

/** Names of registered fields at `location` (for `type` when given; otherwise for any type), de-duplicated. */
export function fieldsFor(location: FieldLocation, type?: ElementType): readonly string[] {
  const names: string[] = [];
  for (const spec of MOCKUP_FIELD_SPECS) {
    if (spec.location !== location) continue;
    if (type !== undefined && spec.appliesTo !== undefined && !spec.appliesTo.includes(type)) continue;
    if (!names.includes(spec.name)) names.push(spec.name);
  }
  return names;
}

export function isSchemaV2Field(name: string): boolean {
  return (
    MOCKUP_FIELD_SPECS.some((spec) => spec.name === name && spec.schemaV2) ||
    DOCUMENT_FIELD_SPECS.some((spec) => spec.name === name && spec.schemaV2)
  );
}
