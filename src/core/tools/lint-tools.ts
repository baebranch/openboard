/**
 * `openboard.board.lint`: design checks (text overflow, overlaps, missing fonts, low contrast, off-grid
 * positions, inconsistent spacing, hard-coded colors that match tokens). Read-only.
 */
import { LINT_RULES, lintBoard, type LintResult, type LintRule } from '../lint/lint';
import { s } from '../schema/builder';
import type { DefaultToolRegistry, ToolDefinition } from './registry';
import { ToolFailure } from './tool-failure';

interface LintInput {
  board?: string;
  ids?: string[];
  rules?: LintRule[];
  grid?: number;
  mode?: 'light' | 'dark';
  limit?: number;
}

export interface LintToolOptions {
  installedFonts?: () => readonly string[] | undefined;
}

export function lintTool(options: LintToolOptions = {}): ToolDefinition<LintInput, LintResult> {
  return {
    name: 'openboard.board.lint',
    description:
      'Check a board, or `ids` and their descendants, for design problems: text-overflow, overlap, missing-font, approximate-font, low-contrast (WCAG AA), off-grid (with `grid`), inconsistent-spacing, hard-coded-color (a literal equal to a token value) and empty-text. `rules` limits the checks; `mode` (light | dark) judges colors in that token mode. Each finding has `rule`, `severity`, `ids`, `message` and, when obvious, a `fix` to pass to element.update. Run it before you finish a screen. Read-only.',
    inputSchema: s.object({
      board: s.opt(s.string({ minLength: 1 })),
      ids: s.opt(s.array(s.string({ minLength: 1 }), { minItems: 1, maxItems: 5000 })),
      rules: s.opt(s.array(s.enum([...LINT_RULES]), { minItems: 1 })),
      grid: s.opt(s.number({ min: 0, max: 1000 })),
      mode: s.opt(s.enum(['light', 'dark'])),
      limit: s.opt(s.integer({ min: 1, max: 1000 })),
    }),
    outputSchema: s.object({
      findings: s.array(
        s.object({
          rule: s.enum([...LINT_RULES]),
          severity: s.enum(['error', 'warning', 'info']),
          ids: s.array(s.string()),
          message: s.string(),
          fix: s.opt(s.object({})),
        }),
      ),
      counts: s.object({}),
      truncated: s.boolean(),
      checked: s.integer({ min: 0 }),
    }),
    readOnly: true,
    async: true,
    boardResolution: 'required-or-active',
    handler(ctx, input) {
      if (!ctx.model) throw new ToolFailure('no_board', 'No board is available for this tool');
      const doc = ctx.model.getDocument();
      if (input.ids) {
        const known = new Set(doc.elements.map((e) => e.id));
        const missing = input.ids.filter((id) => !known.has(id));
        if (missing.length > 0) throw new ToolFailure('not_found', `Unknown element ids: ${missing.slice(0, 10).join(', ')}`);
      }
      const installed = options.installedFonts?.();
      return lintBoard(doc, {
        ...(input.ids ? { ids: input.ids } : {}),
        ...(input.rules ? { rules: input.rules } : {}),
        ...(input.grid !== undefined ? { grid: input.grid } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
        ...(input.limit !== undefined ? { limit: input.limit } : {}),
        ...(installed ? { installedFonts: installed } : {}),
      });
    },
  };
}

export function registerLintTools(registry: Pick<DefaultToolRegistry, 'register'>, options: LintToolOptions = {}): void {
  registry.register(lintTool(options));
}
