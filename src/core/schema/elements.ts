import { ELEMENT_TYPES, type ElementType } from '../model/types';
import { fieldsFor } from '../model/mockup-fields';
import {
  ALT_TEXT_MAX,
  COORD_RANGE,
  EDGE_LABEL_MAX,
  FONT_SIZE_RANGE,
  FREEHAND_BASE_WIDTH_RANGE,
  LIBRARY_NAME_LENGTH,
  MIN_SIZE,
  OPACITY_RANGE,
  ROTATION_RANGE,
  STROKE_WIDTH_RANGE,
  ZOOM_RANGE,
} from '../model/ranges';
import {
  CROSS_AXIS_ALIGNS,
  LAYOUT_MODES,
  LAYOUT_SPACING_RANGE,
  MAIN_AXIS_ALIGNS,
  MAX_GRID_COLUMNS,
  SIZING_MODES,
  STACK_DIRECTIONS,
} from '../layout/types';
import { COMPONENT_NAME_MAX } from '../components/types';
import { MAX_FONT_VALUE_LENGTH, MAX_TOKENS_PER_CATEGORY } from '../tokens/types';
import {
  BLEND_MODES,
  BLUR_RANGE,
  BORDER_WIDTH_RANGE,
  DASH_RANGE,
  EFFECT_COLOR_PATTERN,
  GRADIENT_STOPS,
  GRADIENT_TYPES,
  MAX_SHADOWS,
  SHADOW_BLUR_RANGE,
  SHADOW_OFFSET_RANGE,
  SHADOW_SPREAD_RANGE,
  SHADOW_TYPES,
  STROKE_ALIGNS,
  UNIT_RANGE,
} from '../model/effects';
import {
  LETTER_SPACING_RANGE,
  LINE_HEIGHT_RANGE,
  MAX_LINES_RANGE,
  PARAGRAPH_SPACING_RANGE,
  TEXT_DECORATIONS,
  TEXT_FITS,
  TEXT_TRANSFORMS,
} from '../model/typography';
import { extend, s, type JsonSchema, type Prop } from './builder';

const LITERAL_COLOR = '(theme:default|#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))';
const TOKEN_REF = 'token:[A-Za-z0-9._-]{1,64}';
const HEX_COLOR = `^(${LITERAL_COLOR}|${TOKEN_REF})$`;

/** Color field: a literal color or a Token_Reference. */
export const color = (): JsonSchema => s.string({ pattern: HEX_COLOR });
/** Literal color only (used for Token values, which can never be references). */
export const literalColor = (): JsonSchema => s.string({ pattern: `^${LITERAL_COLOR}$` });
const coord = (): JsonSchema => s.number({ min: COORD_RANGE.min, max: COORD_RANGE.max });
const id = (): JsonSchema => s.string({ minLength: 1 });

export const point = (): JsonSchema => s.object({ x: coord(), y: coord() });

export const viewportSchema = (): JsonSchema =>
  s.object({ x: coord(), y: coord(), zoom: s.number({ min: ZOOM_RANGE.min, max: ZOOM_RANGE.max }) });

const effectColor = (): JsonSchema => s.string({ pattern: EFFECT_COLOR_PATTERN });
const opacityPct = (): JsonSchema => s.number({ min: OPACITY_RANGE.min, max: OPACITY_RANGE.max });
const unit = (): JsonSchema => s.number({ min: UNIT_RANGE.min, max: UNIT_RANGE.max });

const shadowSchema = (): JsonSchema =>
  s.object({
    type: s.enum([...SHADOW_TYPES]),
    x: s.number({ min: SHADOW_OFFSET_RANGE.min, max: SHADOW_OFFSET_RANGE.max }),
    y: s.number({ min: SHADOW_OFFSET_RANGE.min, max: SHADOW_OFFSET_RANGE.max }),
    blur: s.number({ min: SHADOW_BLUR_RANGE.min, max: SHADOW_BLUR_RANGE.max }),
    spread: s.number({ min: SHADOW_SPREAD_RANGE.min, max: SHADOW_SPREAD_RANGE.max }),
    color: effectColor(),
    opacity: s.opt(opacityPct()),
  });

const gradientSchema = (): JsonSchema =>
  s.object({
    type: s.enum([...GRADIENT_TYPES]),
    angle: s.opt(s.number()),
    center: s.opt(s.object({ x: unit(), y: unit() })),
    stops: s.array(s.object({ offset: unit(), color: effectColor(), opacity: s.opt(opacityPct()) }), {
      minItems: GRADIENT_STOPS.min,
      maxItems: GRADIENT_STOPS.max,
    }),
  });

/** Schema for each effect style field, keyed by field name. */
const effectStyleSchemas: Record<string, () => JsonSchema> = {
  shadows: () => s.array(shadowSchema(), { maxItems: MAX_SHADOWS }),
  fillGradient: gradientSchema,
  strokeGradient: gradientSchema,
  borderWidths: () => s.array(s.number({ min: BORDER_WIDTH_RANGE.min, max: BORDER_WIDTH_RANGE.max }), { minItems: 4, maxItems: 4 }),
  strokeAlign: () => s.enum([...STROKE_ALIGNS]),
  strokeDash: () => s.array(s.number({ min: DASH_RANGE.min, max: DASH_RANGE.max }), { minItems: 2, maxItems: 2 }),
  blendMode: () => s.enum([...BLEND_MODES]),
  layerBlur: () => s.number({ min: BLUR_RANGE.min, max: BLUR_RANGE.max }),
  backgroundBlur: () => s.number({ min: BLUR_RANGE.min, max: BLUR_RANGE.max }),
};

const effectStyleProps = (type: ElementType): Record<string, Prop> =>
  Object.fromEntries(
    fieldsFor('style', type)
      .filter((name) => name in effectStyleSchemas)
      .map((name) => [name, s.opt(effectStyleSchemas[name]!())]),
  );

const styleSchema = (type: string): JsonSchema =>
  s.object({
    ...effectStyleProps(type as ElementType),
    ...(fieldsFor('style', type as ElementType).includes('cornerRadii')
      ? { cornerRadii: s.opt(s.array(s.number({ min: 0 }), { minItems: 4, maxItems: 4 })) }
      : {}),
    ...(fieldsFor('style', type as ElementType).includes('imageFill')
      ? { imageFill: s.opt(s.object({ assetId: id(), fit: s.enum(['cover', 'contain', 'stretch']) })) }
      : {}),
    fill: color(),
    stroke: color(),
    strokeWidth: s.number({ min: STROKE_WIDTH_RANGE.min, max: STROKE_WIDTH_RANGE.max }),
    strokeStyle: s.enum(['solid', 'dashed', 'dotted']),
    opacity: s.number({ min: OPACITY_RANGE.min, max: OPACITY_RANGE.max }),
    cornerRadius: s.number({ min: 0 }),
  });

/** Layout gap / padding side: a number in range, or a Token_Reference to a number Token (Req 11.15). */
const spacing = (): JsonSchema => ({
  anyOf: [s.number({ min: LAYOUT_SPACING_RANGE.min, max: LAYOUT_SPACING_RANGE.max }), s.string({ pattern: `^${TOKEN_REF}$` })],
});
const sizingMode = (): JsonSchema => s.enum([...SIZING_MODES]);

const sizingSchema = (): JsonSchema => s.object({ width: sizingMode(), height: sizingMode() });

const layoutSchema = (): JsonSchema =>
  s.object({
    direction: s.enum([...STACK_DIRECTIONS]),
    gap: spacing(),
    padding: s.object({ top: spacing(), right: spacing(), bottom: spacing(), left: spacing() }),
    mainAlign: s.enum([...MAIN_AXIS_ALIGNS]),
    crossAlign: s.enum([...CROSS_AXIS_ALIGNS]),
    mode: s.opt(s.enum([...LAYOUT_MODES])),
    wrap: s.opt(s.boolean()),
    rowGap: s.opt(spacing()),
    columns: s.opt(s.integer({ min: 1, max: MAX_GRID_COLUMNS })),
  });

const baseProps = (type: string): JsonSchema =>
  s.object({
    id: id(),
    type: s.const(type),
    x: coord(),
    y: coord(),
    width: s.number({ min: MIN_SIZE }),
    height: s.number({ min: MIN_SIZE }),
    rotation: s.number({ min: ROTATION_RANGE.min, max: ROTATION_RANGE.max }),
    parentId: s.opt(id()),
    locked: s.opt(s.boolean()),
    groupId: s.opt(s.string()),
    sizing: s.opt(sizingSchema()),
    ignoreLayout: s.opt(s.boolean()),
    alignSelf: s.opt(s.enum(['start', 'center', 'end', 'stretch'])),
    minWidth: s.opt(s.number({ min: MIN_SIZE, max: 100_000 })),
    maxWidth: s.opt(s.number({ min: MIN_SIZE, max: 100_000 })),
    minHeight: s.opt(s.number({ min: MIN_SIZE, max: 100_000 })),
    maxHeight: s.opt(s.number({ min: MIN_SIZE, max: 100_000 })),
    constraints: s.opt(
      s.object({
        horizontal: s.enum(['left', 'right', 'leftRight', 'center', 'scale']),
        vertical: s.enum(['top', 'bottom', 'topBottom', 'center', 'scale']),
      }),
    ),
    bindings: s.opt({ type: 'object', additionalProperties: s.string({ pattern: `^${TOKEN_REF}$` }) }),
    styleRefs: s.opt(
      s.object({
        text: s.opt(s.string({ minLength: 1 })),
        effect: s.opt(s.string({ minLength: 1 })),
        fill: s.opt(s.string({ minLength: 1 })),
        stroke: s.opt(s.string({ minLength: 1 })),
        textColor: s.opt(s.string({ minLength: 1 })),
      }),
    ),
    style: styleSchema(type),
  });

/** A named style (`BoardDocument.styles`). */
export const styleDefSchema = (): JsonSchema =>
  s.object({
    name: s.string({ minLength: 1, maxLength: 100 }),
    kind: s.enum(['text', 'effect', 'color']),
    description: s.opt(s.string({ maxLength: 500 })),
    props: s.object({}),
  });

const textProps = (): JsonSchema =>
  s.object({
    runs: s.array(
      s.object({
        text: s.string(),
        bold: s.opt(s.boolean()),
        italic: s.opt(s.boolean()),
        underline: s.opt(s.boolean()),
        strike: s.opt(s.boolean()),
        color: s.opt(s.string({ pattern: `^(#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|${TOKEN_REF})$` })),
        fontWeight: s.opt(s.integer({ min: 100, max: 900, multipleOf: 100 })),
      }),
    ),
    fontFamily: s.string(),
    fontSize: s.number({ min: FONT_SIZE_RANGE.min, max: FONT_SIZE_RANGE.max }),
    align: s.enum(['left', 'center', 'right']),
    fontWeight: s.opt(s.integer({ min: 100, max: 900, multipleOf: 100 })),
    textColor: s.opt(color()),
    textWrap: s.opt(s.enum(['none', 'wrap'])),
    letterSpacing: s.opt(s.number({ min: LETTER_SPACING_RANGE.min, max: LETTER_SPACING_RANGE.max })),
    lineHeight: s.opt(s.number({ min: LINE_HEIGHT_RANGE.min, max: LINE_HEIGHT_RANGE.max })),
    paragraphSpacing: s.opt(s.number({ min: PARAGRAPH_SPACING_RANGE.min, max: PARAGRAPH_SPACING_RANGE.max })),
    textTransform: s.opt(s.enum([...TEXT_TRANSFORMS])),
    textDecoration: s.opt(s.enum([...TEXT_DECORATIONS])),
    maxLines: s.opt(s.integer({ min: MAX_LINES_RANGE.min, max: MAX_LINES_RANGE.max })),
    textFit: s.opt(s.enum([...TEXT_FITS])),
    textGradient: s.opt(gradientSchema()),
  });

const metricsSchema = (): JsonSchema =>
  s.object({
    ascent: s.number(),
    descent: s.number(),
    lineGap: s.number(),
    fallback: s.number({ min: 0 }),
    widths: s.array(s.integer({ min: -1 }), { maxItems: 4096 }),
  });

/** A font registered with the board (Req: Slice 2). Bytes live in the Asset named by `assetId`. */
export const registeredFontSchema = (): JsonSchema =>
  s.object({
    family: s.string({ minLength: 1, maxLength: 200 }),
    weight: s.integer({ min: 100, max: 900, multipleOf: 100 }),
    style: s.enum(['normal', 'italic']),
    assetId: id(),
    metrics: s.opt(metricsSchema()),
  });

/** One Override: every Overridable_Property is optional; unknown properties are allowed. */
const overrideSchema = (): JsonSchema =>
  s.object({
    text: s.opt(s.string()),
    fill: s.opt(color()),
    stroke: s.opt(color()),
    textColor: s.opt(color()),
    fontWeight: s.opt(s.integer({ min: 100, max: 900, multipleOf: 100 })),
    imageFill: s.opt(s.object({ assetId: id(), fit: s.enum(['cover', 'contain', 'stretch']) })),
    icon: s.opt(s.string()),
    opacity: s.opt(s.number({ min: OPACITY_RANGE.min, max: OPACITY_RANGE.max })),
    visible: s.opt(s.boolean()),
    width: s.opt(s.number({ min: MIN_SIZE })),
    height: s.opt(s.number({ min: MIN_SIZE })),
  });

const arrowHead = (): JsonSchema => s.enum(['none', 'arrow', 'triangle', 'circle', 'diamond', 'bar']);

const extraProps: Record<string, () => JsonSchema> = {
  rectangle: () => s.object({}),
  ellipse: () => s.object({}),
  diamond: () => s.object({}),
  line: () => s.object({}),
  arrow: () => s.object({}),
  freehand: () =>
    s.object({
      points: s.array(
        s.object({ x: coord(), y: coord(), p: s.opt(s.number({ min: 0, max: 1 })) }),
      ),
      baseWidth: s.number({ min: FREEHAND_BASE_WIDTH_RANGE.min, max: FREEHAND_BASE_WIDTH_RANGE.max }),
    }),
  text: textProps,
  sticky: textProps,
  image: () =>
    s.object({
      assetId: id(),
      crop: s.opt(s.object({ x: s.number(), y: s.number(), w: s.number(), h: s.number() })),
      alt: s.opt(s.string({ maxLength: ALT_TEXT_MAX })),
    }),
  frame: () =>
    s.object({
      name: s.string(),
      preset: s.opt(s.string()),
      clipContent: s.opt(s.boolean()),
      layout: s.opt(layoutSchema()),
      component: s.opt(s.string({ minLength: 1, maxLength: COMPONENT_NAME_MAX })),
      instanceOf: s.opt(id()),
      overrides: s.opt({ type: 'object', additionalProperties: overrideSchema() }),
    }),
  flowNode: () =>
    extend(
      textProps(),
      s.object({
        preset: s.enum([
          'startEnd',
          'process',
          'decision',
          'inputOutput',
          'database',
          'document',
          'annotation',
        ]),
      }),
    ),
  icon: () => s.object({ name: s.string({ minLength: 1, maxLength: 64 }) }),
  edge: () =>
    s.object({
      sourceId: id(),
      targetId: id(),
      routing: s.enum(['straight', 'curved', 'orthogonal']),
      sourceArrow: arrowHead(),
      targetArrow: arrowHead(),
      label: s.opt(s.string({ maxLength: EDGE_LABEL_MAX })),
    }),
};

/** Per-element schemas keyed by element type; returned by `openboard.schema` (Req 13.8). */
export function buildElementSchemas(): Record<string, JsonSchema> {
  const out: Record<string, JsonSchema> = {};
  for (const type of ELEMENT_TYPES) {
    const extra = extraProps[type];
    if (!extra) throw new Error(`No schema for element type ${type}`);
    out[type] = { ...extend(baseProps(type), extra()), title: type };
  }
  return out;
}

const tokenMap = (value: JsonSchema): JsonSchema => ({
  type: 'object',
  propertyNames: { type: 'string', pattern: '^[A-Za-z0-9._-]{1,64}$' },
  additionalProperties: value,
  maxProperties: MAX_TOKENS_PER_CATEGORY,
});

/** Top-level `tokens` collection: at most 500 per category, no Token_Reference as a value. */
export const tokensSchema = (): JsonSchema =>
  s.object({
    // One literal, or exactly one literal per mode (Req 12.1).
    colors: s.opt(tokenMap({ anyOf: [literalColor(), s.object({ light: literalColor(), dark: literalColor() }, { additionalProperties: false })] })),
    fonts: s.opt(
      tokenMap({ type: 'string', minLength: 1, maxLength: MAX_FONT_VALUE_LENGTH, not: { type: 'string', pattern: '^token:' } }),
    ),
    numbers: s.opt(tokenMap({ type: 'number' })),
  });

export const assetSchema = (): JsonSchema =>
  s.object({
    id: id(),
    mime: s.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'font/ttf', 'font/otf', 'font/woff', 'font/woff2']),
    hash: s.string({ pattern: '^[0-9a-fA-F]{64}$' }),
    width: s.number({ min: 0 }),
    height: s.number({ min: 0 }),
    data: s.string(),
  });

export const libraryComponentSchema = (): JsonSchema =>
  s.object({
    id: id(),
    name: s.string({ minLength: LIBRARY_NAME_LENGTH.min, maxLength: LIBRARY_NAME_LENGTH.max }),
    elements: s.array(s.ref('Element')),
    builtin: s.opt(s.boolean()),
    tokens: s.opt(tokensSchema()),
  });
