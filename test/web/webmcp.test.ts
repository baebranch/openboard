/**
 * WebMCP adapter (src/web/webmcp.ts): the five tools are registered with `document.modelContext`, carry
 * annotations, ask before scripts and destructive actions, and dispatch to the board like MCP does.
 */
import { describe, expect, it } from 'vitest';
import { buildFullRegistry } from '../helpers/registry';
import { loadSkill } from '../helpers/skill';
import { EXPOSED_TOOL_NAMES } from '../../src/codemode/surface';
import { buildWebMcpTools, findModelContext, registerWebMcpTools, type WebMcpTool } from '../../src/web/webmcp';

function setup(confirmAnswer = true) {
  const f = buildFullRegistry({ spy: false });
  const skill = loadSkill(f.registry);
  const prompts: string[] = [];
  const tools = buildWebMcpTools(f.registry, {
    skill: () => skill,
    confirm: async (title, message) => {
      prompts.push(`${title}: ${message}`);
      return confirmAnswer;
    },
  });
  const tool = (name: string): WebMcpTool => tools.find((t) => t.name === name)!;
  const run = async (name: string, input: unknown) => JSON.parse(await tool(name).execute(input)) as any;
  return { ...f, tools, tool, run, prompts };
}

describe('WebMCP tools', () => {
  it('are the five exposed tools with their schemas and annotations', () => {
    const { tools, tool } = setup();
    expect(tools.map((t) => t.name)).toEqual([...EXPOSED_TOOL_NAMES]);
    for (const t of tools) expect(t.inputSchema['type']).toBe('object');
    expect(tool('openboard_read_skill').annotations).toEqual({ readOnlyHint: true });
    expect(tool('openboard_call').annotations?.untrustedContentHint).toBe(true);
    // No `workspace` parameter: the page is one window.
    expect(JSON.stringify(tools.map((t) => t.inputSchema))).not.toContain('"workspace"');
  });

  it('read the skill and run actions without prompting', async () => {
    const { tool, run, prompts, model } = setup();
    expect(await tool('openboard_read_skill').execute({})).toContain('design:');
    const r = await run('openboard_call', { action: 'element.create', input: { elements: [{ type: 'rectangle', id: 'a' }] } });
    expect(r.ids).toEqual(['a']);
    expect(model.getDocument().elements).toHaveLength(1);
    expect(prompts).toEqual([]);
  });

  it('asks before scripts and destructive actions, and declining changes nothing', async () => {
    const declined = setup(false);
    await declined.run('openboard_call', { action: 'element.create', input: { elements: [{ type: 'rectangle', id: 'a' }] } });
    const del = await declined.run('openboard_call', { action: 'element.delete', input: { ids: ['a'] } });
    expect(del.error.code).toBe('declined');
    const script = await declined.run('openboard_execute', { code: 'await ob.board().remove("a"); return 1;' });
    expect(script.error.code).toBe('declined');
    expect(declined.model.getDocument().elements).toHaveLength(1);
    expect(declined.prompts).toHaveLength(2);
    expect(declined.prompts[1]).toContain('run script');

    const allowed = setup(true);
    const out = await allowed.run('openboard_execute', { code: 'const ids = await ob.board().create({ type: "rectangle" }); return ids.length;' });
    expect(out).toMatchObject({ result: 1 });
    expect(allowed.model.getDocument().elements).toHaveLength(1);
  });

  it('registers with document.modelContext when present, and not at all without it', async () => {
    const { registry } = setup();
    const skill = loadSkill(registry);
    const seen: { name: string; signal: unknown }[] = [];
    const doc = { modelContext: { registerTool: (t: WebMcpTool, o?: { signal?: AbortSignal }) => void seen.push({ name: t.name, signal: o?.signal }) } };
    const controller = new AbortController();
    const names = await registerWebMcpTools(findModelContext(doc), registry, { skill: () => skill, confirm: async () => true, signal: controller.signal });
    expect(names).toEqual([...EXPOSED_TOOL_NAMES]);
    expect(seen.every((s) => s.signal === controller.signal)).toBe(true);
    expect(findModelContext({})).toBeUndefined();
    const logs: string[] = [];
    expect(await registerWebMcpTools(undefined, registry, { skill: () => skill, confirm: async () => true, log: (m) => logs.push(m) })).toEqual([]);
    expect(logs[0]).toContain('not available');
  });
});
