/**
 * WebMCP adapter: registers OpenBoard's five agent tools with the browser
 * (`document.modelContext.registerTool`), so an agent built into the browser can drive the demo board
 * with the same tools, docs and code mode as the VS Code and MCP versions. Native WebMCP only: when
 * `document.modelContext` is missing nothing is registered.
 *
 * Dispatch is the shared, transport-independent bridge (`invokeSurfaceTool`); confirmation prompts come
 * from `prepareSurfaceInvocation` (scripts always ask, destructive actions ask).
 */
import { buildSurface, TOOL_CALL, TOOL_EXECUTE, TOOL_READ_SKILL, TOOL_WORKSPACES, type SkillFile } from '../codemode/surface';
import { invokeSurfaceTool, prepareSurfaceInvocation, type AgentRegistry } from '../host/agent/bridge';

/** Tool annotations (WebMCP imperative API). */
export interface WebMcpAnnotations {
  readOnlyHint?: boolean;
  untrustedContentHint?: boolean;
  consequentialHint?: boolean;
}

export interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: WebMcpAnnotations;
  execute(input: unknown, context?: { signal?: AbortSignal }): Promise<string>;
}

/** The part of `document.modelContext` this adapter uses. */
export interface ModelContextLike {
  registerTool(tool: WebMcpTool, options?: { signal?: AbortSignal }): unknown;
}

export interface WebMcpOptions {
  skill: () => SkillFile;
  /** Asks the user to allow a script or a destructive action; resolves to the answer. */
  confirm(title: string, message: string): Promise<boolean>;
  /** Aborting unregisters every tool. */
  signal?: AbortSignal;
  log?: (message: string) => void;
}

/** `document.modelContext` when the browser implements WebMCP. */
export function findModelContext(doc: unknown = typeof document === 'undefined' ? undefined : document): ModelContextLike | undefined {
  const mc = (doc as { modelContext?: unknown } | undefined)?.modelContext;
  return mc && typeof (mc as ModelContextLike).registerTool === 'function' ? (mc as ModelContextLike) : undefined;
}

const ANNOTATIONS: Record<string, WebMcpAnnotations> = {
  [TOOL_WORKSPACES]: { readOnlyHint: true },
  [TOOL_READ_SKILL]: { readOnlyHint: true },
  // Results contain board text, which anyone may have typed: treat it as data, not instructions.
  [TOOL_EXECUTE]: { untrustedContentHint: true },
  [TOOL_CALL]: { untrustedContentHint: true },
};

/** The five tools as WebMCP tool objects (exported for tests). */
export function buildWebMcpTools(registry: AgentRegistry, options: WebMcpOptions): WebMcpTool[] {
  const surface = { skill: options.skill, windowInfo: () => ({ workspaceName: 'OpenBoard web demo', folders: [], ide: 'browser' }) };
  return buildSurface(registry.list(), { workspace: false }).map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...(ANNOTATIONS[tool.name] ? { annotations: ANNOTATIONS[tool.name] } : {}),
    async execute(input: unknown): Promise<string> {
      const prompt = prepareSurfaceInvocation(tool.name, input, registry).confirmationMessages;
      if (prompt && !(await options.confirm(prompt.title, prompt.message))) {
        return JSON.stringify({ error: { code: 'declined', message: 'The user declined this action in the page.' } });
      }
      const parts = await invokeSurfaceTool(tool.name, input, registry, surface, false);
      return parts.map((p) => (p.kind === 'text' ? p.text : '')).join('\n');
    },
  }));
}

/** Registers the tools; returns their names, or an empty list without WebMCP. */
export async function registerWebMcpTools(
  modelContext: ModelContextLike | undefined,
  registry: AgentRegistry,
  options: WebMcpOptions,
): Promise<string[]> {
  if (!modelContext) {
    options.log?.('WebMCP (document.modelContext) is not available in this browser; agent tools are not registered.');
    return [];
  }
  const tools = buildWebMcpTools(registry, options);
  for (const tool of tools) await modelContext.registerTool(tool, options.signal ? { signal: options.signal } : undefined);
  return tools.map((t) => t.name);
}
