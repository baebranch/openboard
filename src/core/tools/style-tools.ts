/**
 * `openboard.style.create | update | delete | list | apply`: named text, effect and color styles
 * (`BoardDocument.styles`). Elements link a style per slot through `styleRefs`; the Style_Pass writes the
 * style's properties onto every linked element, so `style.update` restyles them all in one undo step.
 */
import type { Element, StyleDef, StyleKind, StyleRefs } from '../model/types';
import type { ElementPatch, Tx } from '../ops/model';
import { s } from '../schema/builder';
import {
  MAX_STYLES,
  SLOT_KIND,
  STYLE_KINDS,
  STYLE_NAME_RE,
  STYLE_PROPS,
  STYLE_SLOTS,
  slotAppliesTo,
  validateStyleProps,
  type StyleSlot,
} from '../styles/styles';
import type { DefaultToolRegistry, ToolDefinition } from './registry';
import { ToolFailure } from './tool-failure';

const boardProp = () => s.opt(s.string({ minLength: 1 }));
const kindSchema = () => s.enum([...STYLE_KINDS]);
const styleOut = () =>
  s.object({ name: s.string(), kind: kindSchema(), description: s.opt(s.string()), props: s.object({}), uses: s.opt(s.integer({ min: 0 })) });

function requireTx(tx: Tx | undefined): Tx {
  if (!tx) throw new ToolFailure('no_board', 'No board is available for this tool');
  return tx;
}

function stylesOf(tx: Tx): StyleDef[] {
  return tx.doc.styles ?? [];
}

function findStyle(styles: readonly StyleDef[], kind: StyleKind, name: string): number {
  return styles.findIndex((d) => d.kind === kind && d.name === name);
}

function requireStyle(tx: Tx, kind: StyleKind, name: string): number {
  const i = findStyle(stylesOf(tx), kind, name);
  if (i < 0) throw new ToolFailure('not_found', `No ${kind} style named "${name}"`);
  return i;
}

function checkName(name: string): void {
  if (!STYLE_NAME_RE.test(name)) {
    throw new ToolFailure(
      'invalid_input',
      `Style name "${name}" must be 1 to 100 characters: letters, digits, space, period, underscore, slash or hyphen, starting with a letter or digit`,
    );
  }
}

function checkProps(kind: StyleKind, props: unknown): Record<string, unknown> {
  const r = validateStyleProps(kind, props);
  if (!r.ok) throw new ToolFailure('invalid_input', r.error);
  return r.value;
}

/** Slots of `el` that link the style `kind`/`name`. */
function linkedSlots(el: Element, kind: StyleKind, name: string): StyleSlot[] {
  return STYLE_SLOTS.filter((slot) => SLOT_KIND[slot] === kind && el.styleRefs?.[slot] === name);
}

function withRefs(refs: StyleRefs): StyleRefs | undefined {
  return Object.keys(refs).length > 0 ? refs : undefined;
}

function countUses(elements: readonly Element[], kind: StyleKind, name: string): number {
  return elements.filter((el) => linkedSlots(el, kind, name).length > 0).length;
}

// --- create / update --------------------------------------------------------------------------

interface CreateInput {
  board?: string;
  name: string;
  kind: StyleKind;
  props: Record<string, unknown>;
  description?: string;
}

const createTool: ToolDefinition<CreateInput, StyleDef> = {
  name: 'openboard.style.create',
  description:
    `Create a named style that elements can link to. \`kind\` text sets typography (${STYLE_PROPS.text.join(', ')}); effect sets ${STYLE_PROPS.effect.join(', ')}; color sets \`color\` (a color or \`token:<name>\`) and/or \`gradient\`. Names are unique per kind. Link it with style.apply or element.update \`styleRefs\` (slots: text, effect, fill, stroke, textColor); updating the style restyles every linked element.`,
  inputSchema: s.object({
    board: boardProp(),
    name: s.string({ minLength: 1, maxLength: 100 }),
    kind: kindSchema(),
    props: s.object({}),
    description: s.opt(s.string({ maxLength: 500 })),
  }),
  outputSchema: styleOut(),
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = requireTx(ctx.tx);
    checkName(input.name);
    const styles = stylesOf(tx);
    if (findStyle(styles, input.kind, input.name) >= 0) {
      throw new ToolFailure('duplicate_name', `A ${input.kind} style named "${input.name}" already exists (use style.update)`);
    }
    if (styles.length >= MAX_STYLES) throw new ToolFailure('limit_exceeded', `A board holds at most ${MAX_STYLES} styles`);
    const def: StyleDef = {
      name: input.name,
      kind: input.kind,
      ...(input.description !== undefined && input.description !== '' ? { description: input.description } : {}),
      props: checkProps(input.kind, input.props),
    };
    tx.setStyles([...styles, def]);
    return def;
  },
};

interface UpdateInput {
  board?: string;
  name: string;
  kind: StyleKind;
  props?: Record<string, unknown>;
  /** Merge `props` into the existing properties (default) or replace them. */
  replace?: boolean;
  newName?: string;
  description?: string | null;
}

const updateTool: ToolDefinition<UpdateInput, StyleDef & { uses: number }> = {
  name: 'openboard.style.update',
  description:
    'Change a style. `props` merges into its properties (a null value removes one); `replace: true` replaces them. `newName` renames it and relinks every element. Every linked element follows in the same undo step.',
  inputSchema: s.object({
    board: boardProp(),
    name: s.string({ minLength: 1 }),
    kind: kindSchema(),
    props: s.opt(s.object({})),
    replace: s.opt(s.boolean()),
    newName: s.opt(s.string({ minLength: 1, maxLength: 100 })),
    description: s.opt({ oneOf: [s.string({ maxLength: 500 }), { type: 'null' }] }),
  }),
  outputSchema: styleOut(),
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = requireTx(ctx.tx);
    const styles = stylesOf(tx);
    const i = requireStyle(tx, input.kind, input.name);
    const cur = styles[i]!;
    let props = cur.props;
    if (input.props !== undefined) {
      const merged: Record<string, unknown> = input.replace ? {} : { ...cur.props };
      for (const [k, v] of Object.entries(input.props)) {
        if (v === null) delete merged[k];
        else merged[k] = v;
      }
      props = checkProps(cur.kind, merged);
    }
    let name = cur.name;
    if (input.newName !== undefined && input.newName !== cur.name) {
      checkName(input.newName);
      if (findStyle(styles, cur.kind, input.newName) >= 0) {
        throw new ToolFailure('duplicate_name', `A ${cur.kind} style named "${input.newName}" already exists`);
      }
      name = input.newName;
    }
    const description = input.description === null ? undefined : (input.description ?? cur.description);
    const next: StyleDef = {
      ...cur,
      name,
      props,
      ...(description !== undefined && description !== '' ? { description } : {}),
    };
    if (description === undefined || description === '') delete next.description;
    tx.setStyles(styles.map((d, j) => (j === i ? next : d)));
    if (name !== cur.name) {
      for (const el of tx.doc.elements) {
        const slots = linkedSlots(el, cur.kind, cur.name);
        if (slots.length === 0) continue;
        const refs: StyleRefs = { ...el.styleRefs };
        for (const slot of slots) refs[slot] = name;
        tx.update(el.id, { styleRefs: refs } as ElementPatch);
      }
    }
    return { ...next, uses: countUses(tx.doc.elements, cur.kind, name) };
  },
};

// --- delete -----------------------------------------------------------------------------------

interface DeleteInput {
  board?: string;
  name: string;
  kind: StyleKind;
}

const deleteTool: ToolDefinition<DeleteInput, { name: string; kind: StyleKind; unlinked: string[] }> = {
  name: 'openboard.style.delete',
  description:
    'Delete a style. Linked elements are unlinked and keep the values the style last wrote, so nothing changes visually. Returns the unlinked element ids.',
  inputSchema: s.object({ board: boardProp(), name: s.string({ minLength: 1 }), kind: kindSchema() }),
  outputSchema: s.object({ name: s.string(), kind: kindSchema(), unlinked: s.array(s.string()) }),
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = requireTx(ctx.tx);
    const i = requireStyle(tx, input.kind, input.name);
    const unlinked: string[] = [];
    for (const el of tx.doc.elements) {
      const slots = linkedSlots(el, input.kind, input.name);
      if (slots.length === 0) continue;
      const refs: StyleRefs = { ...el.styleRefs };
      for (const slot of slots) delete refs[slot];
      tx.update(el.id, { styleRefs: withRefs(refs) } as ElementPatch);
      unlinked.push(el.id);
    }
    tx.setStyles(stylesOf(tx).filter((_, j) => j !== i));
    return { name: input.name, kind: input.kind, unlinked };
  },
};

// --- list -------------------------------------------------------------------------------------

interface ListInput {
  board?: string;
  kind?: StyleKind;
}

const listTool: ToolDefinition<ListInput, { styles: (StyleDef & { uses: number })[] }> = {
  name: 'openboard.style.list',
  description: 'List the board\'s named styles with their properties and how many elements link each one, optionally for one `kind`. Read-only.',
  inputSchema: s.object({ board: boardProp(), kind: s.opt(kindSchema()) }),
  outputSchema: s.object({ styles: s.array(styleOut()) }),
  readOnly: true,
  async: true,
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    if (!ctx.model) throw new ToolFailure('no_board', 'No board is available for this tool');
    const doc = ctx.model.getDocument();
    const styles = (doc.styles ?? [])
      .filter((d) => input.kind === undefined || d.kind === input.kind)
      .map(({ extra: _extra, ...d }) => ({ ...d, uses: countUses(doc.elements, d.kind, d.name) }));
    return { styles };
  },
};

// --- apply ------------------------------------------------------------------------------------

interface ApplyInput {
  board?: string;
  ids: string[];
  /** Slot to link: text, effect, fill, stroke or textColor. */
  slot: StyleSlot;
  /** Style name, or null to unlink the slot (the element keeps its current values). */
  name: string | null;
}

const applyTool: ToolDefinition<ApplyInput, { ids: string[]; skipped: string[] }> = {
  name: 'openboard.style.apply',
  description:
    'Link a style to elements through a slot: text (text style), effect (effect style), fill, stroke or textColor (color styles). `name: null` unlinks the slot and keeps the current values. Elements the slot does not apply to (for example a text style on a rectangle) are listed in `skipped`. One undo step.',
  inputSchema: s.object({
    board: boardProp(),
    ids: s.array(s.string({ minLength: 1 }), { minItems: 1, maxItems: 5000 }),
    slot: s.enum([...STYLE_SLOTS]),
    name: { oneOf: [s.string({ minLength: 1 }), { type: 'null' }] },
  }),
  outputSchema: s.object({ ids: s.array(s.string()), skipped: s.array(s.string()) }),
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = requireTx(ctx.tx);
    const kind = SLOT_KIND[input.slot];
    if (input.name !== null) requireStyle(tx, kind, input.name);
    const byId = new Map(tx.doc.elements.map((e) => [e.id, e]));
    const missing = input.ids.filter((id) => !byId.has(id));
    if (missing.length > 0) throw new ToolFailure('not_found', `Unknown element ids: ${missing.slice(0, 10).join(', ')}`);
    const ids: string[] = [];
    const skipped: string[] = [];
    for (const id of new Set(input.ids)) {
      const el = byId.get(id)!;
      if (!slotAppliesTo(input.slot, el.type)) {
        skipped.push(id);
        continue;
      }
      const refs: StyleRefs = { ...el.styleRefs };
      if (input.name === null) delete refs[input.slot];
      else refs[input.slot] = input.name;
      tx.update(id, { styleRefs: withRefs(refs) } as ElementPatch);
      ids.push(id);
    }
    return { ids, skipped };
  },
};

export const styleTools: ToolDefinition[] = [
  createTool as ToolDefinition,
  updateTool as ToolDefinition,
  deleteTool as ToolDefinition,
  listTool as ToolDefinition,
  applyTool as ToolDefinition,
];

export function registerStyleTools(registry: Pick<DefaultToolRegistry, 'register'>): void {
  for (const t of styleTools) registry.register(t);
}
