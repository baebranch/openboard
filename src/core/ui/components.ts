/**
 * UI component builders for `openboard.ui.create` and `ob.ui.<component>()`: polished, tokenized
 * mockup parts (buttons, inputs, cards, navigation bars, modals, tables, ...) built from Layout_Frames,
 * Inter text, soft shadows and theme Tokens. Pure: the tool handler creates the returned elements
 * and seeds any missing Token from `UI_TOKENS` (a Token the board already defines keeps its value, so
 * a board can re-theme every helper by updating Tokens).
 */
import type { Color, Element, ElementStyle, Shadow } from '../model/types';
import type { LayoutSpec, Sizing } from '../layout/types';
import type { TokenCollection } from '../tokens/types';

export const UI_COMPONENTS = ['button', 'input', 'card', 'navbar', 'modal', 'table', 'badge', 'avatar', 'toggle', 'tabs', 'list'] as const;
export type UiComponent = (typeof UI_COMPONENTS)[number];

export const UI_VARIANTS = ['primary', 'secondary', 'ghost', 'danger', 'success'] as const;
export type UiVariant = (typeof UI_VARIANTS)[number];
export const UI_SIZES = ['sm', 'md', 'lg'] as const;
export type UiSize = (typeof UI_SIZES)[number];

/** Theme Tokens the helpers reference (colors with light and dark values, radii and spacing, the UI font). */
export const UI_TOKENS: Required<Pick<TokenCollection, 'colors' | 'fonts' | 'numbers'>> = {
  colors: {
    surface: { light: '#ffffff', dark: '#18181b' },
    'surface-muted': { light: '#f4f4f5', dark: '#27272a' },
    border: { light: '#e4e4e7', dark: '#3f3f46' },
    'text-primary': { light: '#18181b', dark: '#fafafa' },
    'text-muted': { light: '#71717a', dark: '#a1a1aa' },
    accent: { light: '#4f46e5', dark: '#818cf8' },
    'accent-subtle': { light: '#eef2ff', dark: '#312e81' },
    'on-accent': '#ffffff',
    danger: { light: '#dc2626', dark: '#f87171' },
    success: { light: '#16a34a', dark: '#4ade80' },
    shadow: { light: '#0f172a', dark: '#000000' },
  },
  fonts: { 'font-ui': 'Inter' },
  numbers: {
    'radius-sm': 6,
    'radius-md': 10,
    'radius-lg': 16,
    'space-xs': 4,
    'space-sm': 8,
    'space-md': 16,
    'space-lg': 24,
  },
};

/** Inputs every helper accepts; each component reads the ones it needs. */
export interface UiProps {
  x?: number;
  y?: number;
  parentId?: string;
  label?: string;
  title?: string;
  text?: string;
  placeholder?: string;
  value?: string;
  variant?: UiVariant;
  size?: UiSize;
  width?: number;
  icon?: string;
  items?: string[];
  active?: number;
  columns?: string[];
  rows?: string[][];
  checked?: boolean;
  action?: string;
  confirm?: string;
  cancel?: string;
}

export interface UiBuild {
  /** Elements to create, parents before children. */
  elements: Element[];
  /** Root element id. */
  id: string;
}

type IdGen = () => string;

const FONT = 'token:font-ui';
const HUG: Sizing = { width: 'hug', height: 'hug' };
const FILL_HUG: Sizing = { width: 'fill', height: 'hug' };
const FIXED_HUG: Sizing = { width: 'fixed', height: 'hug' };

const style = (over: Partial<ElementStyle> = {}): ElementStyle => ({
  fill: 'theme:default',
  stroke: 'theme:default',
  strokeWidth: 0,
  strokeStyle: 'solid',
  opacity: 100,
  cornerRadius: 0,
  ...over,
});

const shadow = (y: number, blur: number, spread: number, opacity: number): Shadow => ({
  type: 'drop',
  x: 0,
  y,
  blur,
  spread,
  color: 'token:shadow',
  opacity,
});
const SHADOW_SM = [shadow(1, 2, 0, 6)];
const SHADOW_MD = [shadow(1, 3, 0, 8), shadow(8, 24, -6, 10)];
const SHADOW_LG = [shadow(2, 6, 0, 8), shadow(24, 48, -12, 22)];

const layout = (
  direction: LayoutSpec['direction'],
  gap: number | string,
  pad: [number | string, number | string],
  mainAlign: LayoutSpec['mainAlign'] = 'start',
  crossAlign: LayoutSpec['crossAlign'] = 'center',
): LayoutSpec => ({
  direction,
  gap,
  padding: { top: pad[0], right: pad[1], bottom: pad[0], left: pad[1] },
  mainAlign,
  crossAlign,
});

interface Ctx {
  id: IdGen;
  x: number;
  y: number;
  out: Element[];
}

function frame(
  c: Ctx,
  parentId: string | undefined,
  name: string,
  opts: {
    width?: number;
    height?: number;
    layout: LayoutSpec;
    sizing: Sizing;
    style?: Partial<ElementStyle>;
    radius?: string;
    clip?: boolean;
  },
): string {
  const id = c.id();
  c.out.push({
    id,
    type: 'frame',
    x: c.x,
    y: c.y,
    width: opts.width ?? 100,
    height: opts.height ?? 40,
    rotation: 0,
    style: style(opts.style),
    name,
    layout: opts.layout,
    sizing: opts.sizing,
    ...(opts.clip ? { clipContent: true } : {}),
    ...(parentId !== undefined ? { parentId } : {}),
    ...(opts.radius ? { bindings: { cornerRadius: `token:${opts.radius}` } } : {}),
  } as Element);
  return id;
}

function text(
  c: Ctx,
  parentId: string,
  value: string,
  opts: { size: number; weight?: number; color: string; sizing?: Sizing; wrap?: boolean; transform?: 'uppercase'; letterSpacing?: number; align?: 'left' | 'center' | 'right' },
): string {
  const id = c.id();
  c.out.push({
    id,
    type: 'text',
    x: c.x,
    y: c.y,
    width: 100,
    height: 20,
    rotation: 0,
    style: style(),
    parentId,
    runs: [{ text: value }],
    fontFamily: FONT,
    fontSize: opts.size,
    align: opts.align ?? 'left',
    fontWeight: opts.weight ?? 400,
    textColor: opts.color,
    lineHeight: 1.4,
    sizing: opts.sizing ?? HUG,
    ...(opts.wrap ? { textWrap: 'wrap' } : {}),
    ...(opts.transform ? { textTransform: opts.transform } : {}),
    ...(opts.letterSpacing !== undefined ? { letterSpacing: opts.letterSpacing } : {}),
  } as Element);
  return id;
}

function icon(c: Ctx, parentId: string, name: string, size: number, color: Color): string {
  const id = c.id();
  c.out.push({
    id,
    type: 'icon',
    x: c.x,
    y: c.y,
    width: size,
    height: size,
    rotation: 0,
    style: style({ stroke: color, strokeWidth: 2 }),
    parentId,
    name,
  } as Element);
  return id;
}

const VARIANT_LOOK: Record<UiVariant, { fill: Color; stroke?: Color; text: Color; shadow?: boolean }> = {
  primary: { fill: 'token:accent', text: 'token:on-accent', shadow: true },
  secondary: { fill: 'token:surface', stroke: 'token:border', text: 'token:text-primary', shadow: true },
  ghost: { fill: 'theme:default', text: 'token:text-primary' },
  danger: { fill: 'token:danger', text: 'token:on-accent', shadow: true },
  success: { fill: 'token:success', text: 'token:on-accent', shadow: true },
};

const BUTTON_SIZE: Record<UiSize, { font: number; pad: [number, number]; icon: number }> = {
  sm: { font: 13, pad: [6, 12], icon: 14 },
  md: { font: 14, pad: [10, 16], icon: 16 },
  lg: { font: 16, pad: [12, 20], icon: 18 },
};

function button(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const look = VARIANT_LOOK[p.variant ?? 'primary'];
  const size = BUTTON_SIZE[p.size ?? 'md'];
  const root = frame(c, parentId, `Button / ${p.label ?? 'Button'}`, {
    layout: layout('horizontal', 'token:space-sm', size.pad, 'center'),
    sizing: p.width !== undefined ? { width: 'fixed', height: 'hug' } : HUG,
    ...(p.width !== undefined ? { width: p.width } : {}),
    radius: 'radius-md',
    style: {
      fill: look.fill,
      ...(look.stroke ? { stroke: look.stroke, strokeWidth: 1 } : {}),
      ...(look.shadow ? { shadows: SHADOW_SM } : {}),
    },
  });
  if (p.icon) icon(c, root, p.icon, size.icon, look.text);
  text(c, root, p.label ?? 'Button', { size: size.font, weight: 600, color: look.text });
  return root;
}

function input(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const width = p.width ?? 280;
  const hasLabel = p.label !== undefined && p.label !== '';
  const root = hasLabel
    ? frame(c, parentId, `Input / ${p.label}`, {
        width,
        layout: layout('vertical', 6, [0, 0], 'start', 'start'),
        sizing: FIXED_HUG,
      })
    : undefined;
  if (root) text(c, root, p.label!, { size: 13, weight: 500, color: 'token:text-primary' });
  const field = frame(c, root ?? parentId, root ? 'Field' : 'Input', {
    width,
    layout: layout('horizontal', 'token:space-sm', [10, 12], 'start'),
    sizing: root ? FILL_HUG : FIXED_HUG,
    radius: 'radius-sm',
    style: { fill: 'token:surface', stroke: 'token:border', strokeWidth: 1, shadows: SHADOW_SM },
  });
  if (p.icon) icon(c, field, p.icon, 16, 'token:text-muted');
  const filled = p.value !== undefined && p.value !== '';
  text(c, field, filled ? p.value! : (p.placeholder ?? 'Placeholder'), {
    size: 14,
    color: filled ? 'token:text-primary' : 'token:text-muted',
    sizing: FILL_HUG,
  });
  return root ?? field;
}

function card(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const root = frame(c, parentId, `Card / ${p.title ?? 'Card title'}`, {
    width: p.width ?? 320,
    layout: layout('vertical', 'token:space-sm', ['token:space-lg', 'token:space-lg'], 'start', 'start'),
    sizing: FIXED_HUG,
    radius: 'radius-lg',
    style: { fill: 'token:surface', stroke: 'token:border', strokeWidth: 1, shadows: SHADOW_MD },
  });
  text(c, root, p.title ?? 'Card title', { size: 18, weight: 600, color: 'token:text-primary', sizing: FILL_HUG, wrap: true });
  text(c, root, p.text ?? 'Supporting text that explains what this card is about in a sentence or two.', {
    size: 14,
    color: 'token:text-muted',
    sizing: FILL_HUG,
    wrap: true,
  });
  if (p.action) button(c, root, { label: p.action, variant: 'primary', size: 'sm' });
  return root;
}

function navbar(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const root = frame(c, parentId, 'Navbar', {
    width: p.width ?? 1200,
    layout: layout('horizontal', 'token:space-lg', [14, 'token:space-lg'], 'spaceBetween'),
    sizing: FIXED_HUG,
    style: { fill: 'token:surface', stroke: 'token:border', strokeWidth: 1, borderWidths: [0, 0, 1, 0] },
  });
  text(c, root, p.title ?? 'Product', { size: 18, weight: 700, color: 'token:text-primary', letterSpacing: -0.2 });
  const links = frame(c, root, 'Links', { layout: layout('horizontal', 'token:space-lg', [0, 0]), sizing: HUG });
  const items = p.items ?? ['Home', 'Pricing', 'Docs', 'About'];
  items.forEach((label, i) =>
    text(c, links, label, { size: 14, weight: 500, color: i === (p.active ?? 0) ? 'token:text-primary' : 'token:text-muted' }),
  );
  button(c, root, { label: p.action ?? 'Sign in', variant: 'primary', size: 'sm' });
  return root;
}

function modal(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const root = frame(c, parentId, `Modal / ${p.title ?? 'Dialog title'}`, {
    width: p.width ?? 440,
    layout: layout('vertical', 'token:space-md', ['token:space-lg', 'token:space-lg'], 'start', 'start'),
    sizing: FIXED_HUG,
    radius: 'radius-lg',
    style: { fill: 'token:surface', stroke: 'token:border', strokeWidth: 1, shadows: SHADOW_LG },
  });
  const head = frame(c, root, 'Header', { layout: layout('vertical', 6, [0, 0], 'start', 'start'), sizing: FILL_HUG });
  text(c, head, p.title ?? 'Dialog title', { size: 20, weight: 600, color: 'token:text-primary', sizing: FILL_HUG, wrap: true });
  text(c, head, p.text ?? 'Describe what happens next so the person can decide with confidence.', {
    size: 14,
    color: 'token:text-muted',
    sizing: FILL_HUG,
    wrap: true,
  });
  const foot = frame(c, root, 'Actions', { layout: layout('horizontal', 'token:space-sm', [0, 0], 'end'), sizing: FILL_HUG });
  button(c, foot, { label: p.cancel ?? 'Cancel', variant: 'secondary', size: 'md' });
  button(c, foot, { label: p.confirm ?? 'Confirm', variant: p.variant === 'danger' ? 'danger' : 'primary', size: 'md' });
  return root;
}

function table(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const columns = p.columns ?? ['Name', 'Status', 'Role'];
  const rows = p.rows ?? [
    ['Ada Lovelace', 'Active', 'Owner'],
    ['Alan Turing', 'Invited', 'Editor'],
    ['Grace Hopper', 'Active', 'Viewer'],
  ];
  const root = frame(c, parentId, 'Table', {
    width: p.width ?? 640,
    layout: layout('vertical', 0, [0, 0], 'start', 'start'),
    sizing: FIXED_HUG,
    radius: 'radius-md',
    clip: true,
    style: { fill: 'token:surface', stroke: 'token:border', strokeWidth: 1, shadows: SHADOW_SM },
  });
  const header = frame(c, root, 'Header row', {
    layout: layout('horizontal', 'token:space-md', [10, 'token:space-md']),
    sizing: FILL_HUG,
    style: { fill: 'token:surface-muted' },
  });
  for (const col of columns) {
    text(c, header, col, { size: 12, weight: 600, color: 'token:text-muted', sizing: FILL_HUG, transform: 'uppercase', letterSpacing: 0.4 });
  }
  rows.forEach((row, r) => {
    const line = frame(c, root, `Row ${r + 1}`, {
      layout: layout('horizontal', 'token:space-md', [12, 'token:space-md']),
      sizing: FILL_HUG,
      style: { stroke: 'token:border', strokeWidth: 1, borderWidths: [1, 0, 0, 0] },
    });
    columns.forEach((_, i) => text(c, line, row[i] ?? '', { size: 14, color: i === 0 ? 'token:text-primary' : 'token:text-muted', sizing: FILL_HUG, weight: i === 0 ? 500 : 400 }));
  });
  return root;
}

function badge(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const variant = p.variant ?? 'primary';
  const look: { fill: Color; text: Color } =
    variant === 'secondary' || variant === 'ghost'
      ? { fill: 'token:surface-muted', text: 'token:text-primary' }
      : variant === 'primary'
        ? { fill: 'token:accent-subtle', text: 'token:accent' }
        : { fill: `token:${variant}`, text: 'token:on-accent' };
  const root = frame(c, parentId, `Badge / ${p.label ?? 'Badge'}`, {
    layout: layout('horizontal', 'token:space-xs', [2, 10], 'center'),
    sizing: HUG,
    style: { fill: look.fill, cornerRadius: 11 },
  });
  if (p.icon) icon(c, root, p.icon, 12, look.text);
  text(c, root, p.label ?? 'Badge', { size: 12, weight: 600, color: look.text });
  return root;
}

function avatar(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const size = p.size === 'sm' ? 32 : p.size === 'lg' ? 56 : 40;
  const root = frame(c, parentId, `Avatar / ${p.label ?? 'AB'}`, {
    width: size,
    height: size,
    layout: layout('horizontal', 0, [0, 0], 'center', 'center'),
    sizing: { width: 'fixed', height: 'fixed' },
    style: { fill: 'token:accent-subtle', stroke: 'token:surface', strokeWidth: 2, cornerRadius: size / 2 },
  });
  text(c, root, (p.label ?? 'AB').slice(0, 3), { size: Math.round(size * 0.38), weight: 600, color: 'token:accent' });
  return root;
}

function toggle(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const on = p.checked ?? true;
  const track = (owner: string | undefined): string => {
    const t = frame(c, owner, on ? 'Toggle (on)' : 'Toggle (off)', {
      width: 40,
      height: 24,
      layout: layout('horizontal', 0, [2, 2], on ? 'end' : 'start', 'center'),
      sizing: { width: 'fixed', height: 'fixed' },
      style: { fill: on ? 'token:accent' : 'token:border', cornerRadius: 12 },
    });
    const knob = c.id();
    c.out.push({
      id: knob,
      type: 'ellipse',
      x: c.x,
      y: c.y,
      width: 20,
      height: 20,
      rotation: 0,
      style: style({ fill: 'token:on-accent', shadows: [shadow(1, 3, 0, 20)] }),
      parentId: t,
    } as Element);
    return t;
  };
  if (!p.label) return track(parentId);
  const root = frame(c, parentId, `Toggle / ${p.label}`, { layout: layout('horizontal', 10, [0, 0]), sizing: HUG });
  track(root);
  text(c, root, p.label, { size: 14, color: 'token:text-primary' });
  return root;
}

function tabs(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const items = p.items ?? ['Overview', 'Activity', 'Settings'];
  const active = p.active ?? 0;
  const root = frame(c, parentId, 'Tabs', {
    layout: layout('horizontal', 'token:space-xs', ['token:space-xs', 'token:space-xs']),
    sizing: HUG,
    radius: 'radius-md',
    style: { fill: 'token:surface-muted' },
  });
  items.forEach((label, i) => {
    const selected = i === active;
    const tab = frame(c, root, `Tab / ${label}`, {
      layout: layout('horizontal', 0, [6, 14], 'center'),
      sizing: HUG,
      radius: 'radius-sm',
      style: selected ? { fill: 'token:surface', shadows: SHADOW_SM } : {},
    });
    text(c, tab, label, { size: 14, weight: 500, color: selected ? 'token:text-primary' : 'token:text-muted' });
  });
  return root;
}

function list(c: Ctx, parentId: string | undefined, p: UiProps): string {
  const items = p.items ?? ['Inbox', 'Starred', 'Sent', 'Archive'];
  const root = frame(c, parentId, 'List', {
    width: p.width ?? 320,
    layout: layout('vertical', 0, [0, 0], 'start', 'start'),
    sizing: FIXED_HUG,
    radius: 'radius-md',
    clip: true,
    style: { fill: 'token:surface', stroke: 'token:border', strokeWidth: 1, shadows: SHADOW_SM },
  });
  items.forEach((label, i) => {
    const row = frame(c, root, `Item / ${label}`, {
      layout: layout('horizontal', 'token:space-sm', [12, 'token:space-md']),
      sizing: FILL_HUG,
      style: i === 0 ? {} : { stroke: 'token:border', strokeWidth: 1, borderWidths: [1, 0, 0, 0] },
    });
    if (p.icon) icon(c, row, p.icon, 16, 'token:text-muted');
    text(c, row, label, { size: 14, color: 'token:text-primary', sizing: FILL_HUG });
  });
  return root;
}

const BUILDERS: Record<UiComponent, (c: Ctx, parentId: string | undefined, p: UiProps) => string> = {
  button,
  input,
  card,
  navbar,
  modal,
  table,
  badge,
  avatar,
  toggle,
  tabs,
  list,
};

/** Builds a component's elements (parents first) at `props.x`/`props.y`; the Layout_Pass settles positions. */
export function buildUi(component: UiComponent, props: UiProps, newId: IdGen): UiBuild {
  const c: Ctx = { id: newId, x: props.x ?? 0, y: props.y ?? 0, out: [] };
  const id = BUILDERS[component](c, props.parentId, props);
  return { elements: c.out, id };
}
