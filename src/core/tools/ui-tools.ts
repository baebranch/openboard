/**
 * `openboard.ui.create`: inserts a polished, tokenized UI component (button, input, card, navbar,
 * modal, table, badge, avatar, toggle, tabs, list) built from Layout_Frames, Inter text and soft
 * shadows. Missing theme Tokens are seeded (existing ones keep their values, so updating a Token
 * restyles every helper). One undo step.
 */
import { stackAppendPoint } from '../layout/stack';
import { newId } from '../model/ids';
import { s } from '../schema/builder';
import { frameNestingProblem } from '../shapes';
import { scanTokenReferences } from '../tokens/references';
import type { TokenCategory, TokenValue } from '../tokens/types';
import { UI_COMPONENTS, UI_SIZES, UI_TOKENS, UI_VARIANTS, buildUi, type UiComponent, type UiProps } from '../ui/components';
import type { DefaultToolRegistry, ToolDefinition } from './registry';
import { ToolFailure } from './tool-failure';

interface UiInput extends UiProps {
  board?: string;
  component: UiComponent;
  /** Frame name of the root (default: derived from the component and its label). */
  name?: string;
}

interface UiOutput {
  id: string;
  ids: string[];
  tokensCreated: string[];
}

const str = (max = 200) => s.opt(s.string({ maxLength: max }));

export const uiCreateTool: ToolDefinition<UiInput, UiOutput> = {
  name: 'openboard.ui.create',
  description:
    `Insert a ready-made, polished UI component: ${UI_COMPONENTS.join(', ')}. It is built from Auto Layout frames, Inter text, soft shadows and theme tokens (surface, border, text-primary, text-muted, accent, radius-*, space-*), so it looks right in light and dark mode and restyles when a token changes; missing tokens are created. Props: x, y, parentId (a frame; a Layout_Frame arranges it), label, title, text, placeholder, value, variant (${UI_VARIANTS.join(' | ')}), size (${UI_SIZES.join(' | ')}), width, icon (icon name), items (navbar links, tabs, list rows), active (selected index), columns and rows (table), checked (toggle), action (card or navbar button), confirm and cancel (modal). Returns the root \`id\`, every created id, and the tokens it created.`,
  inputSchema: s.object({
    board: s.opt(s.string({ minLength: 1 })),
    component: s.enum([...UI_COMPONENTS]),
    x: s.opt(s.number({ min: -1e7, max: 1e7 })),
    y: s.opt(s.number({ min: -1e7, max: 1e7 })),
    parentId: s.opt(s.string({ minLength: 1 })),
    name: str(200),
    label: str(),
    title: str(),
    text: str(2000),
    placeholder: str(),
    value: str(),
    variant: s.opt(s.enum([...UI_VARIANTS])),
    size: s.opt(s.enum([...UI_SIZES])),
    width: s.opt(s.number({ min: 16, max: 10000 })),
    icon: s.opt(s.string({ minLength: 1, maxLength: 100 })),
    items: s.opt(s.array(s.string({ maxLength: 200 }), { maxItems: 50 })),
    active: s.opt(s.integer({ min: 0, max: 49 })),
    columns: s.opt(s.array(s.string({ maxLength: 200 }), { minItems: 1, maxItems: 20 })),
    rows: s.opt(s.array(s.array(s.string({ maxLength: 500 }), { maxItems: 20 }), { maxItems: 200 })),
    checked: s.opt(s.boolean()),
    action: str(),
    confirm: str(),
    cancel: str(),
  }),
  outputSchema: s.object({ id: s.string(), ids: s.array(s.string()), tokensCreated: s.array(s.string()) }),
  boardResolution: 'required-or-active',
  handler(ctx, input) {
    const tx = ctx.tx;
    if (!tx) throw new ToolFailure('no_board', 'No board is available for this tool');
    if (input.parentId !== undefined) {
      const parent = tx.doc.elements.find((e) => e.id === input.parentId);
      if (!parent) throw new ToolFailure('not_found', `Element not found: ${input.parentId}`);
      if (parent.type !== 'frame') throw new ToolFailure('invalid_parent', `parentId must be a frame; ${input.parentId} is a ${parent.type}`);
    }
    const { board: _b, component, name, ...props } = input;
    void _b;
    // Without a position, a component added to a stack goes after the children already there.
    if (input.parentId !== undefined && props.x === undefined && props.y === undefined) {
      const parent = tx.doc.elements.find((e) => e.id === input.parentId)!;
      const at = stackAppendPoint(parent, tx.doc.elements);
      if (at) Object.assign(props, at);
    }
    const built = buildUi(component, props, newId);
    if (name !== undefined && name !== '') {
      const root = built.elements.find((e) => e.id === built.id);
      if (root && root.type === 'frame') (root as { name: string }).name = name;
    }

    // Seed the theme tokens the component references and the board lacks.
    const tokensCreated: string[] = [];
    const seen = new Set<string>();
    for (const ref of scanTokenReferences(built.elements)) {
      const key = `${ref.category}:${ref.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const source = (UI_TOKENS as Record<string, Record<string, TokenValue>>)[ref.category];
      if (!source || !Object.prototype.hasOwnProperty.call(source, ref.name)) continue;
      const existing = tx.doc.tokens?.[ref.category as TokenCategory] as Record<string, unknown> | undefined;
      if (existing && Object.prototype.hasOwnProperty.call(existing, ref.name)) continue;
      try {
        tx.createToken(ref.category as TokenCategory, ref.name, structuredClone(source[ref.name]!));
      } catch (err) {
        throw new ToolFailure('invalid_token', err instanceof Error ? err.message : String(err));
      }
      tokensCreated.push(key);
    }

    const ids = built.elements.map((el) => tx.create(el).id);
    const problem = frameNestingProblem(tx.doc.elements, ids);
    if (problem !== undefined) throw new ToolFailure('invalid_parent', problem);
    return { id: built.id, ids, tokensCreated };
  },
};

export function registerUiTools(registry: Pick<DefaultToolRegistry, 'register'>): void {
  registry.register(uiCreateTool as ToolDefinition);
}
