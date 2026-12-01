/**
 * `openboard.element.create | update | query | delete` (Req 13.4, 13.5, 13.14, 13.17, 6.8).
 * Handlers are synchronous and mutate only through the transaction `tx` they are given.
 */
import { COMPONENT_NAME_MAX, ROOT_OVERRIDE_KEY, type Override } from '../components/types';
import { ELEMENT_TYPES, fieldsFor, maxCornerRadius, type Element, type ElementType } from '../model';
import { ownedProperties, validateBindings, validateStyleRefs } from '../styles/styles';
import {
  CROSS_AXIS_ALIGNS,
  LAYOUT_MODES,
  LAYOUT_SPACING_RANGE,
  MAIN_AXIS_ALIGNS,
  MAX_GRID_COLUMNS,
  SIZING_MODES,
  STACK_DIRECTIONS,
  type LayoutSpec,
  type Sizing,
  type Spacing,
} from '../layout/types';
import { stackAppendPoint } from '../layout/stack';
import { scanTokenReferences } from '../tokens/references';
import { isTokenReference, tokenRefName, validateTokenName } from '../tokens/validate';
import {
  validateBlendMode,
  validateBlur,
  validateBorderWidths,
  validateGradient,
  validateShadows,
  validateStrokeAlign,
  validateStrokeDash,
} from '../model/effects';
import { MIN_SIZE, OPACITY_RANGE } from '../model/ranges';
import { TYPOGRAPHY_VALIDATORS } from '../model/typography';
import type { TextRun } from '../model/types';
import { isRunColor, isRunWeight } from '../text/runs';
import { fontStatus, missingFontMessage } from '../text/fonts';
import type { BoardDocument } from '../model/types';
import type { ElementInput, ElementPatch, Tx } from '../ops';
import { validateProperty } from '../properties';
import { buildElementSchemas } from '../schema/elements';
import { s, type JsonSchema } from '../schema/builder';
import { defaultStyle, frameNestingProblem } from '../shapes';
import type { DefaultToolRegistry, ToolContext, ToolDefinition } from './registry';

export const MAX_SELECTED = 1000;
export const MAX_PAGE = 500;
export const DEFAULT_PAGE = 100;

class ToolFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Rejects the whole edit (the throw rolls the transaction back) when it breaks Frame nesting (Req 21.6). */
function assertFrameNesting(tx: Tx, changedIds: readonly string[]): void {
  const problem = frameNestingProblem(tx.doc.elements, changedIds);
  if (problem !== undefined) throw new ToolFailure('invalid_parent', problem);
}

// --- property normalisation ---------------------------------------------------------------------

const STYLE_KEYS: readonly string[] = [
  'fill', 'stroke', 'strokeWidth', 'strokeStyle', 'opacity', 'cornerRadius',
  ...fieldsFor('style'),
];
const BASE_NUMBER_KEYS = ['x', 'y', 'width', 'height', 'rotation'] as const;
const TEXT_TYPES: readonly ElementType[] = ['text', 'sticky', 'flowNode'];
const ARROW_HEADS = ['none', 'arrow', 'triangle', 'circle', 'diamond', 'bar'];
const PASS_ENUMS: Record<string, readonly string[]> = {
  routing: ['straight', 'curved', 'orthogonal'],
  sourceArrow: ARROW_HEADS,
  targetArrow: ARROW_HEADS,
  preset: ['startEnd', 'process', 'decision', 'inputOutput', 'database', 'document', 'annotation'],
};

/** Non-descriptor properties settable per element type (besides the common ones). */
function passthroughKeys(type: ElementType): readonly string[] {
  const common = ['locked', 'groupId', 'parentId', ...fieldsFor('base', type)];
  return [...passthroughBase(type, common), ...fieldsFor('type', type)];
}

function passthroughBase(type: ElementType, common: string[]): readonly string[] {
  switch (type) {
    case 'text':
    case 'sticky':
      return [...common, 'runs', 'text', 'fontFamily'];
    case 'flowNode':
      return [...common, 'runs', 'text', 'fontFamily', 'preset'];
    case 'frame':
      return [...common, 'name', 'preset'];
    case 'edge':
      return [...common, 'sourceId', 'targetId', 'routing', 'sourceArrow', 'targetArrow', 'label'];
    case 'image':
      return [...common, 'assetId', 'alt', 'crop'];
    case 'freehand':
      return [...common, 'points'];
    default:
      return common;
  }
}

const DESCRIPTOR_KEYS: readonly string[] = [
  ...BASE_NUMBER_KEYS,
  ...STYLE_KEYS,
  'fontSize',
  'align',
  'baseWidth',
];

/** `style.cornerRadii`: exactly four finite numbers, each between 0 and half the shorter side. */
function validateCornerRadii(
  type: ElementType,
  value: unknown,
  size: { width: number; height: number },
  where: string,
): [number, number, number, number] {
  const path = `style.cornerRadii (${type})`;
  if (!Array.isArray(value) || value.length !== 4) {
    throw new ToolFailure('invalid_property', `${where}: "${path}" must be an array of exactly four numbers`);
  }
  const max = maxCornerRadius(size.width, size.height);
  for (let i = 0; i < 4; i++) {
    const v: unknown = value[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new ToolFailure('invalid_property', `${where}: "${path}[${i}]" must be a finite number`);
    }
    if (v < 0 || v > max) {
      throw new ToolFailure('invalid_property', `${where}: "${path}[${i}]" must be between 0 and ${max}`);
    }
  }
  return [value[0], value[1], value[2], value[3]] as [number, number, number, number];
}

/** `style.imageFill`: `{ assetId, fit }`; the asset need not exist (dangling ids are valid). */
function validateImageFill(
  type: ElementType,
  value: unknown,
  where: string,
): { assetId: string; fit: 'cover' | 'contain' | 'stretch' } {
  const path = `style.imageFill (${type})`;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ToolFailure('invalid_property', `${where}: "${path}" must be an object with assetId and fit`);
  }
  const { assetId, fit, ...rest } = value as Record<string, unknown>;
  const extra = Object.keys(rest)[0];
  if (extra !== undefined) {
    throw new ToolFailure('invalid_property', `${where}: "${path}.${extra}" is not a known property`);
  }
  if (typeof assetId !== 'string' || assetId.length === 0) {
    throw new ToolFailure('invalid_property', `${where}: "${path}.assetId" must be a non-empty string`);
  }
  if (fit !== 'cover' && fit !== 'contain' && fit !== 'stretch') {
    throw new ToolFailure('invalid_property', `${where}: "${path}.fit" must be one of: cover, contain, stretch`);
  }
  return { assetId, fit };
}

/** Validators for the visual-effect style fields, keyed by property name. */
const EFFECT_VALIDATORS: Record<string, (value: unknown, path: string) => { ok: true; value: unknown } | { ok: false; error: string }> = {
  shadows: validateShadows,
  fillGradient: validateGradient,
  strokeGradient: validateGradient,
  borderWidths: validateBorderWidths,
  strokeAlign: validateStrokeAlign,
  strokeDash: validateStrokeDash,
  blendMode: validateBlendMode,
  layerBlur: validateBlur,
  backgroundBlur: validateBlur,
};

/** `runs`: text plus optional bold, italic, underline, strike, color (hex or token) and fontWeight. */
function validateRuns(value: unknown, where: string): TextRun[] {
  if (!Array.isArray(value)) throw new ToolFailure('invalid_property', `${where}: "runs" must be an array of { text, ... } runs`);
  return value.map((r: unknown, i) => {
    const p = `runs[${i}]`;
    if (typeof r !== 'object' || r === null || Array.isArray(r)) throw new ToolFailure('invalid_property', `${where}: "${p}" must be an object with text`);
    const run = r as Record<string, unknown>;
    if (typeof run['text'] !== 'string') throw new ToolFailure('invalid_property', `${where}: "${p}.text" must be a string`);
    for (const k of ['bold', 'italic', 'underline', 'strike'] as const) {
      if (run[k] !== undefined && typeof run[k] !== 'boolean') throw new ToolFailure('invalid_property', `${where}: "${p}.${k}" must be a boolean`);
    }
    if (run['color'] !== undefined && !isRunColor(run['color'])) {
      throw new ToolFailure('invalid_property', `${where}: "${p}.color" must be a hex color or a token reference`);
    }
    if (run['fontWeight'] !== undefined && !isRunWeight(run['fontWeight'])) {
      throw new ToolFailure('invalid_property', `${where}: "${p}.fontWeight" must be an integer from 100 to 900 in steps of 100`);
    }
    return run as unknown as TextRun;
  });
}

const ICON_NAME_MAX = 64;
/** Req 23.3: default Icon size and stroke width in canvas units. */
const ICON_DEFAULT_SIZE = 24;
const ICON_DEFAULT_STROKE_WIDTH = 2;

/** `component`: a string of 1 to 100 characters after trimming; the trimmed value is stored. */
function validateComponentName(value: unknown, where: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (typeof value !== 'string' || trimmed.length < 1 || trimmed.length > COMPONENT_NAME_MAX) {
    throw new ToolFailure('invalid_property', `${where}: "component" must be a name of 1 to ${COMPONENT_NAME_MAX} characters`);
  }
  return trimmed;
}

const COLOR_RE = /^(?:theme:default|#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|token:[A-Za-z0-9._-]{1,64})$/;

/** Validates one Overridable_Property value; returns an error message or undefined. */
export function overrideValueError(key: string, v: unknown, root: boolean): string | undefined {
  switch (key) {
    case 'text':
      return typeof v === 'string' ? undefined : 'must be a string';
    case 'icon':
      return typeof v === 'string' && v.length >= 1 && v.length <= ICON_NAME_MAX
        ? undefined
        : `must be a string of 1 to ${ICON_NAME_MAX} characters`;
    case 'fill':
    case 'stroke':
    case 'textColor':
      return typeof v === 'string' && COLOR_RE.test(v) ? undefined : 'must be "theme:default", a hex color, or a token reference';
    case 'fontWeight':
      return typeof v === 'number' && Number.isInteger(v) && v >= 100 && v <= 900 && v % 100 === 0
        ? undefined
        : 'must be an integer from 100 to 900 in steps of 100';
    case 'opacity':
      return typeof v === 'number' && Number.isFinite(v) && v >= OPACITY_RANGE.min && v <= OPACITY_RANGE.max
        ? undefined
        : `must be a number from ${OPACITY_RANGE.min} to ${OPACITY_RANGE.max}`;
    case 'visible':
      if (root) return 'is not valid on the instance root (key "")';
      return typeof v === 'boolean' ? undefined : 'must be true or false';
    case 'width':
    case 'height':
      if (!root) return 'is only valid on the instance root (key "")';
      return typeof v === 'number' && Number.isFinite(v) && v >= MIN_SIZE ? undefined : `must be a number of at least ${MIN_SIZE}`;
    case 'imageFill': {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return 'must be an object with assetId and fit';
      const { assetId, fit, ...rest } = v as Record<string, unknown>;
      if (Object.keys(rest).length > 0) return `has unknown property "${Object.keys(rest)[0]}"`;
      if (typeof assetId !== 'string' || assetId.length === 0) return 'assetId must be a non-empty string';
      if (fit !== 'cover' && fit !== 'contain' && fit !== 'stretch') return 'fit must be one of: cover, contain, stretch';
      return undefined;
    }
    default:
      return 'is not an overridable property';
  }
}

/** `overrides`: a map from master child id (or `''` for the instance root) to Overridable_Property values. */
function validateOverrides(value: unknown, where: string): Record<string, Override> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ToolFailure('invalid_property', `${where}: "overrides" must be an object keyed by master child id`);
  }
  const out: Record<string, Override> = {};
  for (const [childId, entry] of Object.entries(value as Record<string, unknown>)) {
    const path = `overrides[${JSON.stringify(childId)}]`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new ToolFailure('invalid_property', `${where}: "${path}" must be an object`);
    }
    for (const [key, v] of Object.entries(entry as Record<string, unknown>)) {
      const error = overrideValueError(key, v, childId === ROOT_OVERRIDE_KEY);
      if (error !== undefined) throw new ToolFailure('invalid_property', `${where}: "${path}.${key}" ${error}`);
    }
    out[childId] = { ...(entry as Override) };
  }
  return out;
}

function plainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Rejects keys outside `allowed`, naming the full property path. */
function rejectUnknownKeys(obj: Record<string, unknown>, allowed: readonly string[], path: string, where: string): void {
  const extra = Object.keys(obj).find((k) => !allowed.includes(k));
  if (extra !== undefined) throw new ToolFailure('invalid_property', `${where}: "${path}.${extra}" is not a known property`);
}

function validateSpacing(value: unknown, path: string, where: string): Spacing {
  // Req 11.15: a Token_Reference to a number Token is accepted; a missing Token resolves to 0.
  if (typeof value === 'string' && isTokenReference(value)) {
    if (!validateTokenName(tokenRefName(value)).ok) {
      throw new ToolFailure('invalid_property', `${where}: "${path}" has an invalid token name`);
    }
    return value;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ToolFailure('invalid_property', `${where}: "${path}" must be a finite number or a "token:<name>" number Token reference`);
  }
  if (value < LAYOUT_SPACING_RANGE.min || value > LAYOUT_SPACING_RANGE.max) {
    throw new ToolFailure(
      'invalid_property',
      `${where}: "${path}" must be between ${LAYOUT_SPACING_RANGE.min} and ${LAYOUT_SPACING_RANGE.max}`,
    );
  }
  return value;
}

function validateEnumValue<T extends string>(value: unknown, allowed: readonly T[], path: string, where: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new ToolFailure('invalid_property', `${where}: "${path}" must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

/**
 * `layout`: a complete LayoutConfig; gap and padding sides are finite numbers from 0 to 1000, or
 * `token:<name>` references to number Tokens (Req 11.15).
 */
function validateLayout(value: unknown, where: string): LayoutSpec {
  if (!plainObject(value)) {
    throw new ToolFailure('invalid_property', `${where}: "layout" must be an object`);
  }
  rejectUnknownKeys(value, ['direction', 'gap', 'padding', 'mainAlign', 'crossAlign', 'mode', 'wrap', 'rowGap', 'columns'], 'layout', where);
  for (const key of ['direction', 'gap', 'padding', 'mainAlign', 'crossAlign']) {
    if (value[key] === undefined) throw new ToolFailure('invalid_property', `${where}: "layout.${key}" is required`);
  }
  const direction = validateEnumValue(value['direction'], STACK_DIRECTIONS, 'layout.direction', where);
  const gap = validateSpacing(value['gap'], 'layout.gap', where);
  const pad = value['padding'];
  if (!plainObject(pad)) throw new ToolFailure('invalid_property', `${where}: "layout.padding" must be an object`);
  rejectUnknownKeys(pad, ['top', 'right', 'bottom', 'left'], 'layout.padding', where);
  const padding = {
    top: validateSpacing(pad['top'], 'layout.padding.top', where),
    right: validateSpacing(pad['right'], 'layout.padding.right', where),
    bottom: validateSpacing(pad['bottom'], 'layout.padding.bottom', where),
    left: validateSpacing(pad['left'], 'layout.padding.left', where),
  };
  const mainAlign = validateEnumValue(value['mainAlign'], MAIN_AXIS_ALIGNS, 'layout.mainAlign', where);
  const crossAlign = validateEnumValue(value['crossAlign'], CROSS_AXIS_ALIGNS, 'layout.crossAlign', where);
  const out: LayoutSpec = { direction, gap, padding, mainAlign, crossAlign };
  if (value['mode'] !== undefined) {
    const mode = validateEnumValue(value['mode'], LAYOUT_MODES, 'layout.mode', where);
    if (mode !== 'stack') out.mode = mode;
  }
  if (value['wrap'] !== undefined) {
    if (typeof value['wrap'] !== 'boolean') throw new ToolFailure('invalid_property', `${where}: "layout.wrap" must be a boolean`);
    if (value['wrap']) out.wrap = true;
  }
  if (value['rowGap'] !== undefined) out.rowGap = validateSpacing(value['rowGap'], 'layout.rowGap', where);
  if (value['columns'] !== undefined) {
    const c = value['columns'];
    if (typeof c !== 'number' || !Number.isInteger(c) || c < 1 || c > MAX_GRID_COLUMNS) {
      throw new ToolFailure('invalid_property', `${where}: "layout.columns" must be an integer from 1 to ${MAX_GRID_COLUMNS}`);
    }
    out.columns = c;
  }
  if (out.mode === 'grid' && out.columns === undefined) {
    throw new ToolFailure('invalid_property', `${where}: "layout.columns" is required when "layout.mode" is "grid"`);
  }
  return out;
}

const ALIGN_SELF = ['start', 'center', 'end', 'stretch'] as const;
const H_CONSTRAINTS = ['left', 'right', 'leftRight', 'center', 'scale'] as const;
const V_CONSTRAINTS = ['top', 'bottom', 'topBottom', 'center', 'scale'] as const;
const SIZE_LIMIT = { min: MIN_SIZE, max: 100_000 } as const;

/** `constraints`: `{ horizontal, vertical }`, how a child follows its (non-layout) Frame when the Frame resizes. */
function validateConstraints(value: unknown, where: string): { horizontal: string; vertical: string } {
  if (!plainObject(value)) {
    throw new ToolFailure('invalid_property', `${where}: "constraints" must be an object with horizontal and vertical`);
  }
  rejectUnknownKeys(value, ['horizontal', 'vertical'], 'constraints', where);
  return {
    horizontal: validateEnumValue(value['horizontal'], H_CONSTRAINTS, 'constraints.horizontal', where),
    vertical: validateEnumValue(value['vertical'], V_CONSTRAINTS, 'constraints.vertical', where),
  };
}

/** Shape-only check of `bindings` / `styleRefs` (names are checked against the board in the handlers). */
function validateRefMap(value: unknown, key: 'bindings' | 'styleRefs', where: string): Record<string, string | null> {
  if (!plainObject(value)) throw new ToolFailure('invalid_property', `${where}: "${key}" must be an object`);
  const out: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== null && (typeof v !== 'string' || v.length === 0)) {
      throw new ToolFailure('invalid_property', `${where}: "${key}.${k}" must be a non-empty string or null`);
    }
    out[k] = v;
  }
  return out;
}

/** `sizing`: `{ width, height }`, each one of fixed, hug, fill. */
function validateSizing(value: unknown, where: string): Sizing {
  if (!plainObject(value)) {
    throw new ToolFailure('invalid_property', `${where}: "sizing" must be an object with width and height`);
  }
  rejectUnknownKeys(value, ['width', 'height'], 'sizing', where);
  return {
    width: validateEnumValue(value['width'], SIZING_MODES, 'sizing.width', where),
    height: validateEnumValue(value['height'], SIZING_MODES, 'sizing.height', where),
  };
}

interface Normalised {
  top: Record<string, unknown>;
  style: Record<string, unknown>;
}

/**
 * Validates `props` (flat names; style properties may be flat) for an element of `type`.
 * `size` supplies width/height for the corner-radius bound when they are not part of `props`.
 */
export function normalise(
  type: ElementType,
  props: Record<string, unknown>,
  size: { width: number; height: number },
  where: string,
): Normalised {
  const top: Record<string, unknown> = {};
  const style: Record<string, unknown> = {};
  const allowed = passthroughKeys(type);

  // Resolve width/height first so cornerRadius is judged against the final size.
  const resolved: Record<string, number | string> = {};
  for (const key of ['width', 'height'] as const) {
    if (key in props) {
      const r = validateProperty(type, key, props[key]);
      if (!r.ok) throw new ToolFailure('invalid_property', `${where}: ${r.error}`);
      resolved[key] = r.value;
    }
  }
  const ctx = {
    width: typeof resolved['width'] === 'number' ? resolved['width'] : size.width,
    height: typeof resolved['height'] === 'number' ? resolved['height'] : size.height,
  };

  for (const [key, value] of Object.entries(props)) {
    if (key === 'id' || key === 'type') {
      throw new ToolFailure('invalid_property', `${where}: "${key}" cannot be set here`);
    }
    if (key === 'width' || key === 'height') {
      top[key] = resolved[key];
    } else if (Object.hasOwn(TYPOGRAPHY_VALIDATORS, key) && fieldsFor('type', type).includes(key)) {
      // `null` removes the field so its default applies again.
      if (value === null) top[key] = undefined;
      else {
        const r = TYPOGRAPHY_VALIDATORS[key]!(value);
        if (!r.ok) throw new ToolFailure('invalid_property', `${where}: ${r.error}`);
        top[key] = r.value;
      }
    } else if (Object.hasOwn(EFFECT_VALIDATORS, key)) {
      if (!fieldsFor('style', type).includes(key)) {
        throw new ToolFailure('unknown_property', `${where}: unknown property "style.${key}" for ${type}`);
      }
      // `null` removes the effect (undefined deletes the key on update).
      if (value === null) style[key] = undefined;
      else {
        const r = EFFECT_VALIDATORS[key]!(value, `style.${key} (${type})`);
        if (!r.ok) throw new ToolFailure('invalid_property', `${where}: ${r.error}`);
        style[key] = r.value;
      }
    } else if (key === 'cornerRadii') {
      if (!fieldsFor('style', type).includes(key)) {
        throw new ToolFailure('unknown_property', `${where}: unknown property "style.cornerRadii" for ${type}`);
      }
      // `null` removes the per-corner override so `cornerRadius` applies again (undefined deletes the key on update).
      style[key] = value === null ? undefined : validateCornerRadii(type, value, ctx, where);
    } else if (key === 'imageFill') {
      if (!fieldsFor('style', type).includes(key)) {
        throw new ToolFailure('unknown_property', `${where}: unknown property "style.imageFill" for ${type}`);
      }
      style[key] = value === null ? undefined : validateImageFill(type, value, where);
    } else if ((key === 'fontWeight' || key === 'textColor') && fieldsFor('type', type).includes(key)) {
      if (key === 'fontWeight') {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 100 || value > 900 || value % 100 !== 0) {
          throw new ToolFailure('invalid_property', `${where}: "fontWeight" must be an integer from 100 to 900 in steps of 100`);
        }
      } else if (
        typeof value !== 'string' ||
        (value !== 'theme:default' &&
          !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) &&
          !/^token:[A-Za-z0-9._-]{1,64}$/.test(value))
      ) {
        throw new ToolFailure(
          'invalid_property',
          `${where}: "textColor" must be "theme:default", a hex color, or a token reference`,
        );
      }
      top[key] = value;
    } else if (key === 'textWrap' && fieldsFor('type', type).includes(key)) {
      if (value !== 'none' && value !== 'wrap') {
        throw new ToolFailure('invalid_property', `${where}: "textWrap" must be one of: none, wrap`);
      }
      top[key] = value;
    } else if (key === 'clipContent' && fieldsFor('type', type).includes(key)) {
      if (typeof value !== 'boolean') {
        throw new ToolFailure('invalid_property', `${where}: "clipContent" must be a boolean`);
      }
      top[key] = value;
    } else if (key === 'layout' && fieldsFor('type', type).includes(key)) {
      top[key] = value === null ? undefined : validateLayout(value, where);
    } else if (key === 'sizing' && fieldsFor('base', type).includes(key)) {
      top[key] = value === null ? undefined : validateSizing(value, where);
    } else if (key === 'alignSelf' && fieldsFor('base', type).includes(key)) {
      top[key] = value === null ? undefined : validateEnumValue(value, ALIGN_SELF, 'alignSelf', where);
    } else if (['minWidth', 'maxWidth', 'minHeight', 'maxHeight'].includes(key) && fieldsFor('base', type).includes(key)) {
      if (value === null) top[key] = undefined;
      else {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < SIZE_LIMIT.min || value > SIZE_LIMIT.max) {
          throw new ToolFailure('invalid_property', `${where}: "${key}" must be a number from ${SIZE_LIMIT.min} to ${SIZE_LIMIT.max}`);
        }
        top[key] = value;
      }
    } else if (key === 'constraints' && fieldsFor('base', type).includes(key)) {
      top[key] = value === null ? undefined : validateConstraints(value, where);
    } else if ((key === 'bindings' || key === 'styleRefs') && fieldsFor('base', type).includes(key)) {
      top[key] = value === null ? null : validateRefMap(value, key, where);
    } else if (key === 'ignoreLayout' && fieldsFor('base', type).includes(key)) {
      if (value !== null && typeof value !== 'boolean') {
        throw new ToolFailure('invalid_property', `${where}: "ignoreLayout" must be a boolean`);
      }
      top[key] = value === null ? undefined : value;
    } else if (key === 'component' && fieldsFor('type', type).includes(key)) {
      // `null` removes the field (undefined deletes the key on update).
      top[key] = value === null ? undefined : validateComponentName(value, where);
    } else if (key === 'name' && type === 'icon') {
      // Any name outside the Icon_Set is valid and preserved (Req 23.14); only the length is checked.
      if (typeof value !== 'string' || value.length < 1 || value.length > ICON_NAME_MAX) {
        throw new ToolFailure('invalid_property', `${where}: "name" must be a string of 1 to ${ICON_NAME_MAX} characters`);
      }
      top[key] = value;
    } else if (key === 'instanceOf' && fieldsFor('type', type).includes(key)) {
      if (value !== null && (typeof value !== 'string' || value.length === 0)) {
        throw new ToolFailure('invalid_property', `${where}: "instanceOf" must be a non-empty element id`);
      }
      top[key] = value === null ? undefined : value;
    } else if (key === 'overrides' && fieldsFor('type', type).includes(key)) {
      top[key] = value === null ? undefined : validateOverrides(value, where);
    } else if (DESCRIPTOR_KEYS.includes(key)) {
      const r = validateProperty(type, key, value, ctx);
      if (!r.ok) throw new ToolFailure('invalid_property', `${where}: ${r.error}`);
      if ((STYLE_KEYS as readonly string[]).includes(key)) style[key] = r.value;
      else top[key] = r.value;
    } else if (allowed.includes(key)) {
      const values = PASS_ENUMS[key];
      if (values && !(typeof value === 'string' && values.includes(value))) {
        throw new ToolFailure('invalid_property', `${where}: "${key}" must be one of: ${values.join(', ')}`);
      }
      if (key === 'fontFamily') {
        if (typeof value !== 'string' || value.length < 1) {
          throw new ToolFailure('invalid_property', `${where}: "fontFamily" must be a non-empty string`);
        }
        if (value.startsWith('token:') && !/^token:[A-Za-z0-9._-]{1,64}$/.test(value)) {
          throw new ToolFailure('invalid_property', `${where}: "fontFamily" has an invalid token reference`);
        }
        top[key] = value;
      } else if (key === 'text') {
        if (typeof value !== 'string') throw new ToolFailure('invalid_property', `${where}: "text" must be a string`);
        top['runs'] = [{ text: value }];
      } else if (key === 'runs') {
        top['runs'] = validateRuns(value, where);
      } else if (key === 'parentId' && value === null) {
        top['parentId'] = undefined;
      } else {
        top[key] = value;
      }
    } else {
      throw new ToolFailure('unknown_property', `${where}: unknown property "${key}" for ${type}`);
    }
  }
  return { top, style };
}

// --- selection ----------------------------------------------------------------------------------

interface Selector {
  ids?: string[];
  type?: ElementType;
  filter?: Record<string, unknown>;
  /** Query-only filters (Req 25.6); combined with AND with every other condition. */
  instanceOf?: string;
  component?: string;
  parentId?: string;
  tokenRef?: string;
}

function matches(el: Element, sel: Selector): boolean {
  if (sel.type !== undefined && el.type !== sel.type) return false;
  const frame = el as { instanceOf?: string; component?: string };
  if (sel.instanceOf !== undefined && frame.instanceOf !== sel.instanceOf) return false;
  if (sel.component !== undefined && frame.component !== sel.component) return false;
  if (sel.parentId !== undefined && el.parentId !== sel.parentId) return false;
  if (sel.tokenRef !== undefined) {
    const wanted = tokenRefName(sel.tokenRef) ?? sel.tokenRef;
    if (!scanTokenReferences(el).some((o) => o.name === wanted)) return false;
  }
  if (sel.filter) {
    const rec = el as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(sel.filter)) {
      const actual = k in rec ? rec[k] : (el.style as unknown as Record<string, unknown>)[k];
      if (actual !== v) return false;
    }
  }
  return true;
}

/** Elements chosen by `sel`, in document order. Unknown ids fail with `not_found` naming them. */
function select(elements: readonly Element[], sel: Selector): Element[] {
  let idSet: Set<string> | undefined;
  if (sel.ids) {
    idSet = new Set(sel.ids);
    const known = new Set(elements.map((e) => e.id));
    const missing = [...idSet].filter((id) => !known.has(id));
    if (missing.length > 0) {
      throw new ToolFailure('not_found', `Element not found: ${missing.join(', ')}`);
    }
  }
  return elements.filter((e) => (idSet === undefined || idSet.has(e.id)) && matches(e, sel));
}

function requireSelector(sel: Selector): void {
  if (sel.ids === undefined && sel.type === undefined && sel.filter === undefined) {
    throw new ToolFailure('invalid_selector', 'Provide at least one of ids, type, or filter');
  }
}

function selectBounded(elements: readonly Element[], sel: Selector): Element[] {
  requireSelector(sel);
  const picked = select(elements, sel);
  if (picked.length === 0) throw new ToolFailure('no_match', 'No elements match the selection');
  if (picked.length > MAX_SELECTED) {
    throw new ToolFailure('too_many_elements', `Selection matches ${picked.length} elements; the limit is ${MAX_SELECTED}`);
  }
  return picked;
}

// --- schemas ------------------------------------------------------------------------------------

const boardProp = () => s.opt(s.string({ minLength: 1 }));
const idList = () => s.array(s.string({ minLength: 1 }), { minItems: 1, maxItems: MAX_SELECTED });
const typeEnum = () => s.enum(ELEMENT_TYPES);

const selectorShape = () => ({
  board: boardProp(),
  ids: s.opt(idList()),
  type: s.opt(typeEnum()),
  filter: s.opt(s.object({})),
});

const REQUIRED_ON_CREATE: Partial<Record<ElementType, string[]>> = {
  edge: ['sourceId', 'targetId'],
  image: ['assetId'],
  freehand: ['points'],
  icon: ['name'],
};

/** Per-type creation schema: only `type` (plus the type's essential references) is required. */
function createItemSchemas(): JsonSchema[] {
  const full = buildElementSchemas();
  return ELEMENT_TYPES.map((type) => {
    const schema = full[type] as JsonSchema;
    const properties = { ...(schema['properties'] as Record<string, JsonSchema>) };
    properties['style'] = s.object({});
    if (TEXT_TYPES.includes(type)) properties['text'] = s.string();
    return { ...schema, properties, required: ['type', ...(REQUIRED_ON_CREATE[type] ?? [])] };
  });
}

const itemsOutput = () => s.array(s.object({}));

// --- create -------------------------------------------------------------------------------------

function typeDefaults(type: ElementType): Record<string, unknown> {
  switch (type) {
    case 'text':
    case 'sticky':
      return { runs: [{ text: '' }], fontFamily: 'sans-serif', fontSize: 16, align: 'left' };
    case 'flowNode':
      return { runs: [{ text: '' }], fontFamily: 'sans-serif', fontSize: 16, align: 'center', preset: 'process' };
    case 'frame':
      return { name: 'Frame' };
    case 'edge':
      return { routing: 'straight', sourceArrow: 'none', targetArrow: 'arrow' };
    case 'freehand':
      return { baseWidth: 4 };
    default:
      return {};
  }
}

/**
 * Resolves `bindings` and `styleRefs` from a normalised `top` against the board: names must exist,
 * entries merge into the element's current maps (`null` removes one; a whole `null` removes the map).
 * On update, setting a property that a linked style owns unlinks that slot, and setting a bound
 * property removes its binding, so an explicit value always wins.
 */
function resolveLinks(
  tx: Tx,
  type: ElementType,
  current: Pick<Element, 'bindings' | 'styleRefs'> | undefined,
  top: Record<string, unknown>,
  style: Record<string, unknown>,
  where: string,
): void {
  const setKeys = [...Object.keys(top), ...Object.keys(style)].filter((k) => k !== 'bindings' && k !== 'styleRefs');
  // bindings
  let bindings: Record<string, string> | undefined = current?.bindings ? { ...current.bindings } : undefined;
  if ('bindings' in top) {
    const v = top['bindings'];
    if (v === null) bindings = undefined;
    else {
      const r = validateBindings(v, type, tx.doc.tokens?.numbers as Record<string, number> | undefined, where);
      if (!r.ok) throw new ToolFailure('invalid_property', r.error);
      bindings = { ...bindings };
      for (const [k, ref] of Object.entries(r.value)) {
        if (ref === null) delete bindings[k];
        else bindings[k] = ref;
      }
    }
  }
  if (current && bindings) for (const k of setKeys) if (k in bindings && !('bindings' in top && plainObject(top['bindings']) && k in top['bindings'])) delete bindings[k];
  // styleRefs
  const styles = tx.doc.styles ?? [];
  let refs: Record<string, string> | undefined = current?.styleRefs ? { ...(current.styleRefs as Record<string, string>) } : undefined;
  if ('styleRefs' in top) {
    const v = top['styleRefs'];
    if (v === null) refs = undefined;
    else {
      const r = validateStyleRefs(v, type, styles, where);
      if (!r.ok) throw new ToolFailure('invalid_property', r.error);
      refs = { ...refs, ...(r.value as Record<string, string>) };
      for (const [slot, name] of Object.entries(v as Record<string, unknown>)) if (name === null) delete refs[slot];
    }
  }
  if (current && refs && !('styleRefs' in top)) {
    const owned = ownedProperties({ ...(current as Element), styleRefs: refs } as Element, styles);
    for (const k of setKeys) {
      const slot = owned.get(k);
      if (slot !== undefined) delete refs[slot];
    }
  }
  const norm = <T extends object>(m: T | undefined): T | undefined => (m && Object.keys(m).length > 0 ? m : undefined);
  const nb = norm(bindings);
  const nr = norm(refs);
  if ('bindings' in top || JSON.stringify(nb) !== JSON.stringify(current?.bindings)) top['bindings'] = nb;
  if ('styleRefs' in top || JSON.stringify(nr) !== JSON.stringify(current?.styleRefs)) top['styleRefs'] = nr;
}

function buildElement(raw: Record<string, unknown>, index: number, tx?: Tx): ElementInput {
  const type = raw['type'] as ElementType;
  const where = `elements[${index}]`;
  const { type: _t, id, style: styleIn, ...rest } = raw;
  void _t;
  const flat = { ...(styleIn as Record<string, unknown> | undefined), ...rest };
  const isIcon = type === 'icon';
  // Without a position, a child of a stack Layout_Frame goes after the children already there.
  const parent = tx && typeof raw['parentId'] === 'string' && raw['x'] === undefined && raw['y'] === undefined ? tx.doc.elements.find((e) => e.id === raw['parentId']) : undefined;
  const at = parent ? stackAppendPoint(parent, tx!.doc.elements) : undefined;
  const defaults = { x: at?.x ?? 0, y: at?.y ?? 0, width: isIcon ? ICON_DEFAULT_SIZE : 100, height: isIcon ? ICON_DEFAULT_SIZE : 100, rotation: 0 };
  const n = normalise(type, flat, { width: defaults.width, height: defaults.height }, where);
  if (tx && ('bindings' in n.top || 'styleRefs' in n.top)) resolveLinks(tx, type, undefined, n.top, n.style, where);
  const el: Record<string, unknown> = {
    ...defaults,
    ...typeDefaults(type),
    ...n.top,
    id,
    type,
    style: { ...defaultStyle(), ...(isIcon ? { strokeWidth: ICON_DEFAULT_STROKE_WIDTH } : {}), ...n.style },
  };
  if (id === undefined) delete el['id'];
  for (const k of Object.keys(el)) if (el[k] === undefined) delete el[k];
  return el as unknown as ElementInput;
}

const createTool: ToolDefinition<{ elements: Record<string, unknown>[] }, { created: Element[]; ids: string[] }> = {
  name: 'openboard.element.create',
  description:
    'Create one or more elements on a board. Each item has a `type` discriminator plus type-specific properties; omitted properties take defaults. Returns the created elements.',
  inputSchema: s.object({
    board: boardProp(),
    elements: s.array(s.union('type', createItemSchemas()), { minItems: 1, maxItems: MAX_SELECTED }),
  }),
  outputSchema: s.object({ created: itemsOutput(), ids: s.array(s.string()), warnings: s.opt(s.array(s.string())) }),
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = needTx(ctx);
    const created = input.elements.map((raw, i) => tx.create(buildElement(raw, i, tx)));
    assertFrameNesting(tx, created.map((e) => e.id));
    return { created, ids: created.map((e) => e.id) };
  },
};

// --- update -------------------------------------------------------------------------------------

/** One axis of a constraint: the child's new start and length inside the resized parent span. */
function constrainAxis(mode: string, c0: number, cl: number, p0: number, pl: number, n0: number, nl: number): [number, number] {
  const before = c0 - p0;
  const after = p0 + pl - (c0 + cl);
  switch (mode) {
    case 'right':
    case 'bottom':
      return [n0 + nl - after - cl, cl];
    case 'leftRight':
    case 'topBottom':
      return [n0 + before, Math.max(MIN_SIZE, nl - before - after)];
    case 'center':
      return [n0 + nl / 2 + (c0 + cl / 2 - (p0 + pl / 2)) - cl / 2, cl];
    case 'scale': {
      const k = pl > 0 ? nl / pl : 1;
      return [n0 + before * k, Math.max(MIN_SIZE, cl * k)];
    }
    default:
      return [n0 + before, cl];
  }
}

/**
 * After frames are resized by element.update, moves and resizes their direct children that carry
 * `constraints` (Layout_Frames arrange their own children, so they are skipped). Children that were
 * themselves part of the update keep the values they were given.
 */
function applyConstraints(tx: Tx, before: ReadonlyMap<string, Element>, updated: ReadonlySet<string>): void {
  const round = (v: number): number => Math.round(v * 100) / 100;
  for (const [id, old] of before) {
    if (old.type !== 'frame' || old.layout !== undefined) continue;
    const now = tx.doc.elements.find((e) => e.id === id);
    if (!now || (now.width === old.width && now.height === old.height)) continue;
    for (const child of tx.doc.elements) {
      if (child.parentId !== id || child.constraints === undefined || updated.has(child.id)) continue;
      const [x, width] = constrainAxis(child.constraints.horizontal, child.x, child.width, old.x, old.width, now.x, now.width);
      const [y, height] = constrainAxis(child.constraints.vertical, child.y, child.height, old.y, old.height, now.y, now.height);
      const patch: Record<string, number> = {};
      if (round(x) !== child.x) patch['x'] = round(x);
      if (round(y) !== child.y) patch['y'] = round(y);
      if (round(width) !== child.width) patch['width'] = round(width);
      if (round(height) !== child.height) patch['height'] = round(height);
      if (Object.keys(patch).length > 0) tx.update(child.id, patch as ElementPatch);
    }
  }
}

interface UpdateInput extends Selector {
  set: Record<string, unknown>;
}

const updateTool: ToolDefinition<UpdateInput, { updated: number; ids: string[] }> = {
  name: 'openboard.element.update',
  description:
    'Update 1 to 1000 elements chosen by `ids`, `type`, or a property `filter` (conditions are combined). `set` holds the properties to apply to every selected element; each value is validated against its range.',
  inputSchema: s.object({ ...selectorShape(), set: s.object({}) }),
  outputSchema: s.object({ updated: s.integer({ min: 0 }), ids: s.array(s.string()), warnings: s.opt(s.array(s.string())) }),
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = needTx(ctx);
    if (Object.keys(input.set).length === 0) throw new ToolFailure('invalid_input', '`set` must contain at least one property');
    const picked = selectBounded(tx.doc.elements, input);
    // Validate every element before touching the document; any failure aborts the whole call.
    const patches = picked.map((el) => {
      const n = normalise(el.type, input.set, el, `element ${el.id}`);
      if (el.bindings !== undefined || el.styleRefs !== undefined || 'bindings' in n.top || 'styleRefs' in n.top) {
        resolveLinks(tx, el.type, el, n.top, n.style, `element ${el.id}`);
      }
      const patch: Record<string, unknown> = { ...n.top };
      const style: Record<string, unknown> = { ...n.style };
      const radii = (el.style as { cornerRadii?: readonly number[] }).cornerRadii;
      if (radii && !('cornerRadii' in style) && ('width' in n.top || 'height' in n.top)) {
        const w = typeof n.top['width'] === 'number' ? n.top['width'] : el.width;
        const h = typeof n.top['height'] === 'number' ? n.top['height'] : el.height;
        const max = maxCornerRadius(w, h);
        if (radii.some((r) => r > max)) style['cornerRadii'] = radii.map((r) => Math.min(r, max));
      }
      if (Object.keys(style).length > 0) patch['style'] = style;
      return { id: el.id, patch: patch as ElementPatch };
    });
    const before = new Map(picked.map((el) => [el.id, el]));
    for (const p of patches) tx.update(p.id, p.patch);
    if ('parentId' in input.set) assertFrameNesting(tx, patches.map((p) => p.id));
    if ('width' in input.set || 'height' in input.set) applyConstraints(tx, before, new Set(patches.map((p) => p.id)));
    return { updated: patches.length, ids: patches.map((p) => p.id) };
  },
};

// --- query --------------------------------------------------------------------------------------

interface QueryInput extends Selector {
  limit?: number;
  offset?: number;
  cursor?: string;
}

interface QueryOutput {
  items: Element[];
  total: number;
  offset: number;
  nextOffset?: number;
  nextCursor?: string;
}

const queryTool: ToolDefinition<QueryInput, QueryOutput> = {
  name: 'openboard.element.query',
  description:
    'Query elements by `ids`, `type`, and/or property `filter` (all optional), plus `instanceOf`, `component`, `parentId`, and `tokenRef` (token name referenced in any field) filters, all combined with AND, in z-order, with pagination (`limit` 1 to 500, default 100; `offset` or `cursor` from a previous `nextCursor`). Returns items, total match count, and the next offset/cursor when more remain.',
  inputSchema: s.object({
    ...selectorShape(),
    instanceOf: s.opt(s.string({ minLength: 1 })),
    component: s.opt(s.string({ minLength: 1 })),
    parentId: s.opt(s.string({ minLength: 1 })),
    tokenRef: s.opt(s.string({ minLength: 1 })),
    limit: s.opt(s.integer({ min: 1, max: MAX_PAGE })),
    offset: s.opt(s.integer({ min: 0 })),
    cursor: s.opt(s.string({ minLength: 1 })),
  }),
  outputSchema: s.object({
    items: itemsOutput(),
    total: s.integer({ min: 0 }),
    offset: s.integer({ min: 0 }),
    nextOffset: s.opt(s.integer({ min: 0 })),
    nextCursor: s.opt(s.string()),
  }),
  readOnly: true,
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = needTx(ctx);
    let offset = input.offset ?? 0;
    if (input.cursor !== undefined) {
      if (!/^\d+$/.test(input.cursor)) throw new ToolFailure('invalid_cursor', `Invalid cursor: ${input.cursor}`);
      offset = Number(input.cursor);
    }
    const limit = input.limit ?? DEFAULT_PAGE;
    const all = select(tx.doc.elements, input);
    const items = all.slice(offset, offset + limit);
    const out: QueryOutput = { items, total: all.length, offset };
    const next = offset + items.length;
    if (items.length > 0 && next < all.length) {
      out.nextOffset = next;
      out.nextCursor = String(next);
    }
    return out;
  },
};

// --- delete -------------------------------------------------------------------------------------

const deleteTool: ToolDefinition<Selector, { deleted: string[]; cascaded: string[] }> = {
  name: 'openboard.element.delete',
  description:
    'Delete 1 to 1000 elements chosen by `ids`, `type`, or a property `filter`. Edges attached to a deleted element are deleted too and reported in `cascaded`. Destructive.',
  inputSchema: s.object(selectorShape()),
  outputSchema: s.object({ deleted: s.array(s.string()), cascaded: s.array(s.string()) }),
  destructive: true,
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = needTx(ctx);
    const picked = selectBounded(tx.doc.elements, input);
    const requested = picked.map((e) => e.id);
    const before = tx.doc.elements.map((e) => e.id);
    for (const id of requested) {
      // A requested edge may already have been removed by the cascade of an earlier delete.
      if (tx.doc.elements.some((e) => e.id === id)) tx.remove(id);
    }
    const after = new Set(tx.doc.elements.map((e) => e.id));
    const asked = new Set(requested);
    const cascaded = before.filter((id) => !after.has(id) && !asked.has(id));
    return { deleted: requested, cascaded };
  },
};

function needTx(ctx: ToolContext): Tx {
  if (!ctx.tx) throw new ToolFailure('no_board', 'No board is available for this tool');
  return ctx.tx;
}

export const elementTools: ToolDefinition[] = [createTool, updateTool, queryTool, deleteTool];

export interface ElementToolOptions {
  /** Installed font families once known (undefined while unknown: then only clearly missing fonts warn). */
  installedFonts?: () => readonly string[] | undefined;
}

/**
 * Missing-font warnings for the given elements: a font that is not bundled, registered or installed
 * renders with sans-serif, so the agent is told which elements are affected and what to use instead.
 */
export function fontWarnings(
  doc: Pick<BoardDocument, 'elements' | 'fonts' | 'tokens'>,
  ids: readonly string[],
  installed: readonly string[] | undefined,
): string[] {
  const byFamily = new Map<string, string[]>();
  const wanted = new Set(ids);
  const fonts = doc.tokens?.fonts as Record<string, string> | undefined;
  for (const el of doc.elements) {
    if (!wanted.has(el.id) || !('fontFamily' in el) || typeof el.fontFamily !== 'string') continue;
    const name = tokenRefName(el.fontFamily);
    const family = name === undefined ? el.fontFamily : (fonts?.[name] ?? 'sans-serif');
    if (fontStatus(family, doc.fonts ?? [], installed) !== 'missing') continue;
    const list = byFamily.get(family) ?? [];
    list.push(el.id);
    byFamily.set(family, list);
  }
  const out: string[] = [];
  for (const [family, els] of byFamily) {
    const shown = els.slice(0, 5).join(', ') + (els.length > 5 ? ` and ${els.length - 5} more` : '');
    out.push(`element${els.length > 1 ? 's' : ''} ${shown}: ${missingFontMessage(family, 'missing')}`);
  }
  return out;
}

/** Adds `warnings` to a create/update result when a touched element uses a font that will not render. */
function withFontWarnings<I, O extends { ids: string[] }>(def: ToolDefinition<I, O>, options: ElementToolOptions): ToolDefinition<I, O & { warnings?: string[] }> {
  return {
    ...def,
    handler(ctx, input) {
      const out = def.handler(ctx, input) as O;
      const tx = ctx.tx;
      if (!tx) return out;
      const warnings = fontWarnings(tx.doc, out.ids, options.installedFonts?.());
      return warnings.length > 0 ? { ...out, warnings } : out;
    },
  };
}

export function registerElementTools(registry: Pick<DefaultToolRegistry, 'register'>, options: ElementToolOptions = {}): void {
  registry.register(withFontWarnings(createTool, options) as ToolDefinition);
  registry.register(withFontWarnings(updateTool, options) as ToolDefinition);
  registry.register(queryTool);
  registry.register(deleteTool);
}
