/**
 * The `ob` API of code mode: the guest prelude (runs inside the sandbox), the host dispatcher that
 * turns `ob` calls into registry tool calls, and the TypeScript declarations shown to agents.
 * Pure: no node or vscode imports, shared by the MCP server and the VS Code LM tools.
 */
import { elementDocs, propLines, type ElementDocs } from './element-docs';
import type { HostCallResult } from './sandbox';
import { UI_COMPONENTS, UI_SIZES, UI_VARIANTS } from '../core/ui/components';

export const TOOL_PREFIX = 'openboard.';

// --- guest prelude ------------------------------------------------------------------------------

/**
 * Runs once in the sandbox before the script. Captures the two host functions and removes them
 * from the global object, defines `console` and a frozen `ob`. Everything else lives host-side.
 */
export const GUEST_PRELUDE = `(function () {
  var UI_KINDS = ${JSON.stringify(UI_COMPONENTS)};
  var hostCall = globalThis.__ob_call;
  var hostLog = globalThis.__ob_log;
  delete globalThis.__ob_call;
  delete globalThis.__ob_log;
  async function call(method, args) {
    var res = JSON.parse(await hostCall(method, JSON.stringify(args)));
    if (res.ok) return res.value;
    var msg = '[' + res.error.code + '] ' + res.error.message;
    if (res.error.issues !== undefined) {
      try { msg += ' ' + JSON.stringify(res.error.issues).slice(0, 1500); } catch (e) {}
    }
    var err = new Error(msg);
    err.name = 'OpenBoardError';
    err.code = res.error.code;
    if (res.error.issues !== undefined) err.issues = res.error.issues;
    throw err;
  }
  function fmt(v) {
    if (typeof v === 'string') return v;
    try { var s = JSON.stringify(v); return s === undefined ? String(v) : s; } catch (e) { return String(v); }
  }
  function logger(level) { return function () { hostLog(level, Array.prototype.map.call(arguments, fmt).join(' ')); }; }
  Object.defineProperty(globalThis, 'console', {
    value: Object.freeze({ log: logger('log'), info: logger('log'), debug: logger('log'), warn: logger('warn'), error: logger('error') }),
    writable: false, configurable: false,
  });
  function board(path) {
    return Object.freeze({
      path: path,
      summary: function () { return call('summary', [path]); },
      query: function (q) { return call('query', [path, q]); },
      get: function (id) { return call('get', [path, id]); },
      create: async function (els) {
        var r = await call('create', [path, els]);
        if (Array.isArray(r)) return r;
        r.warnings.forEach(function (w) { hostLog('warn', w); });
        return r.ids;
      },
      update: function (ids, set) { return call('update', [path, ids, set]); },
      remove: function (ids) { return call('remove', [path, ids]); },
      arrange: function (action, opts) { return call('arrange', [path, action, opts]); },
      connect: function (a, b, c) { return call('connect', [path, a, b, c]); },
      layout: function (opts) { return call('layout', [path, opts]); },
      importMermaid: function (text, opts) { return call('importMermaid', [path, text, opts]); },
      library: function () { return call('library', [path]); },
      insertComponent: function (c, opts) { return call('insertComponent', [path, c, opts]); },
      tokens: function (opts) { return call('tokens', [path, opts]); },
      createToken: function (input) { return call('createToken', [path, input]); },
      updateToken: function (input) { return call('updateToken', [path, input]); },
      renameToken: function (input) { return call('renameToken', [path, input]); },
      deleteToken: function (input) { return call('deleteToken', [path, input]); },
      detachTokens: function (opts) { return call('detachTokens', [path, opts]); },
      tokenMode: function (mode) { return call('tokenMode', [path, mode]); },
      components: function () { return call('components', [path]); },
      createComponent: function (input) { return call('createComponent', [path, input]); },
      removeComponent: function (id) { return call('removeComponent', [path, id]); },
      createInstance: function (input) { return call('createInstance', [path, input]); },
      setOverride: function (input) { return call('setOverride', [path, input]); },
      resetOverride: function (input) { return call('resetOverride', [path, input]); },
      detachInstance: function (id) { return call('detachInstance', [path, id]); },
      searchIcons: function (keyword) { return call('searchIcons', [path, keyword]); },
      viewport: function (opts) { return call('viewport', [path, opts]); },
      export: function (opts) { return call('export', [path, opts]); },
      preview: function (opts) { return call('preview', [path, opts]); },
      lint: function (opts) { return call('lint', [path, opts]); },
      batch: function (ops, opts) { return call('batch', [path, ops, opts]); },
      attempt: async function (fn) {
        try { return { ok: true, value: await fn() }; }
        catch (e) { return { ok: false, error: { code: e && e.code ? e.code : 'script_error', message: e && e.message ? e.message : String(e) } }; }
      },
      fonts: function () { return call('fonts', [path]); },
      registerFont: function (input) { return call('registerFont', [path, input]); },
      styles: function (opts) { return call('styles', [path, opts]); },
      createStyle: function (input) { return call('createStyle', [path, input]); },
      updateStyle: function (input) { return call('updateStyle', [path, input]); },
      deleteStyle: function (input) { return call('deleteStyle', [path, input]); },
      applyStyle: function (input) { return call('applyStyle', [path, input]); },
      ui: Object.freeze(UI_KINDS.reduce(function (o, k) {
        o[k] = function (props) { return call('ui', [path, k, props]); };
        return o;
      }, {})),
      save: function () { return call('save', [path]); },
    });
  }
  Object.defineProperty(globalThis, 'ob', {
    value: Object.freeze({
      boards: function () { return call('boards', []); },
      board: function (path) { return board(path); },
      call: function (tool, input) { return call('call', [tool, input]); },
    }),
    writable: false, configurable: false,
  });
})();`;

// --- host dispatcher ----------------------------------------------------------------------------

/** One registry invocation; resolves to the registry result (which may be `{ error }`). */
export type InvokeTool = (name: string, input: unknown) => Promise<unknown>;

class ObError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The `{ error: { code, message, issues? } }` shape, or a failed batch `{ ok: false, error: { reason } }`. */
export function toolError(result: unknown): { code: string; message: string; issues?: unknown } | undefined {
  if (!isObj(result) || !isObj(result.error)) return undefined;
  const e = result.error;
  if (result.ok === false) {
    const where = typeof e.index === 'number' ? ` (operation ${e.index})` : '';
    return { code: 'batch_failed', message: `${String(e.reason ?? 'batch failed')}${where}`, ...(e.issues ? { issues: e.issues } : {}) };
  }
  return {
    code: typeof e.code === 'string' ? e.code : 'error',
    message: typeof e.message === 'string' ? e.message : '',
    ...(e.issues ? { issues: e.issues } : {}),
  };
}

export function toolName(action: string): string {
  return action.startsWith(TOOL_PREFIX) ? action : `${TOOL_PREFIX}${action}`;
}

function asIds(v: unknown, what: string): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v as string[];
  throw new ObError('invalid_input', `${what} must be a string or an array of strings`);
}

const optObj = (v: unknown, what: string): Record<string, unknown> => {
  if (v === undefined || v === null) return {};
  if (!isObj(v)) throw new ObError('invalid_input', `${what} must be an object`);
  return v;
};

export interface DispatcherOptions {
  invoke: InvokeTool;
  /** Board used by `ob.board()` with no path and by `ob.call` without `board`. Active board when absent. */
  defaultBoard?: string;
}

/** Builds the host side of `ob`: `(method, args) => HostCallResult`. Never rejects. */
export function createDispatcher(options: DispatcherOptions): (method: string, args: unknown[]) => Promise<HostCallResult> {
  const run = async (tool: string, input: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const result = await options.invoke(toolName(tool), input);
    const err = toolError(result);
    if (err) throw new ObError(err.code, err.message, err.issues);
    return isObj(result) ? result : { value: result };
  };
  const on = (path: unknown): Record<string, unknown> => {
    const board = path ?? options.defaultBoard;
    if (board === undefined || board === null) return {};
    if (typeof board !== 'string' || board.length === 0) throw new ObError('invalid_input', 'board path must be a non-empty string');
    return { board };
  };

  const methods: Record<string, (a: unknown[]) => Promise<unknown>> = {
    boards: () => run('board.list', {}),
    summary: ([p]) => run('board.summary', on(p)),
    query: ([p, q]) => run('element.query', { ...on(p), ...optObj(q, 'query') }),
    async get([p, id]) {
      if (typeof id !== 'string') throw new ObError('invalid_input', 'get(id): id must be a string');
      const r = await run('element.query', { ...on(p), ids: [id] });
      return (r.items as unknown[] | undefined)?.[0] ?? null;
    },
    async create([p, els]) {
      const elements = Array.isArray(els) ? els : [els];
      const r = await run('element.create', { ...on(p), elements });
      // Warnings (for example a font that renders as sans-serif) ride along; the sandbox logs them.
      return Array.isArray(r.warnings) && r.warnings.length > 0 ? { ids: r.ids, warnings: r.warnings } : r.ids;
    },
    update: ([p, ids, set]) => run('element.update', { ...on(p), ids: asIds(ids, 'ids'), set: optObj(set, 'set') }),
    remove: ([p, ids]) => run('element.delete', { ...on(p), ids: asIds(ids, 'ids') }),
    arrange([p, action, opts]) {
      if (typeof action !== 'string') throw new ObError('invalid_input', 'arrange(action, opts): action must be a string');
      return run('element.arrange', { ...on(p), ...optObj(opts, 'opts'), action });
    },
    connect([p, a, b, c]) {
      let edges: unknown[];
      if (Array.isArray(a)) edges = a;
      else if (isObj(a)) edges = [a];
      else if (typeof a === 'string') {
        const hasTarget = typeof b === 'string';
        edges = [{ sourceId: a, ...(hasTarget ? { targetId: b } : {}), ...optObj(hasTarget ? c : b, 'opts') }];
      } else throw new ObError('invalid_input', 'connect(edges) or connect(sourceId, targetId, opts)');
      return run('connect', { ...on(p), edges });
    },
    layout: ([p, opts]) => run('layout', { ...on(p), ...optObj(opts, 'opts') }),
    importMermaid([p, text, opts]) {
      if (typeof text !== 'string') throw new ObError('invalid_input', 'importMermaid(text): text must be a string');
      return run('import', { ...on(p), ...optObj(opts, 'opts'), source: 'mermaid', text });
    },
    library: ([p]) => run('library.list', on(p)),
    insertComponent([p, c, opts]) {
      if (typeof c !== 'string') throw new ObError('invalid_input', 'insertComponent(idOrName): must be a string');
      return run('library.insert', { ...on(p), ...optObj(opts, 'opts'), component: c });
    },
    tokens: ([p, o]) => run('token.list', { ...on(p), ...optObj(o, 'opts') }),
    createToken: ([p, i]) => run('token.create', { ...on(p), ...optObj(i, 'input') }),
    updateToken: ([p, i]) => run('token.update', { ...on(p), ...optObj(i, 'input') }),
    renameToken: ([p, i]) => run('token.rename', { ...on(p), ...optObj(i, 'input') }),
    deleteToken: ([p, i]) => run('token.delete', { ...on(p), ...optObj(i, 'input') }),
    detachTokens: ([p, o]) => run('token.detach', { ...on(p), ...optObj(o, 'opts') }),
    tokenMode([p, mode]) {
      if (typeof mode !== 'string') throw new ObError('invalid_input', 'tokenMode(mode): mode must be "light", "dark" or "auto"');
      return run('token.mode', { ...on(p), mode });
    },
    components: ([p]) => run('component.list', on(p)),
    createComponent: ([p, i]) => run('component.create', { ...on(p), ...optObj(i, 'input') }),
    removeComponent([p, id]) {
      if (typeof id !== 'string') throw new ObError('invalid_input', 'removeComponent(id): id must be a string');
      return run('component.remove', { ...on(p), id });
    },
    createInstance: ([p, i]) => run('component.instance.create', { ...on(p), ...optObj(i, 'input') }),
    setOverride: ([p, i]) => run('component.instance.override.set', { ...on(p), ...optObj(i, 'input') }),
    resetOverride: ([p, i]) => run('component.instance.override.reset', { ...on(p), ...optObj(i, 'input') }),
    detachInstance([p, id]) {
      if (typeof id !== 'string') throw new ObError('invalid_input', 'detachInstance(id): id must be a string');
      return run('component.instance.detach', { ...on(p), id });
    },
    searchIcons([p, keyword]) {
      if (typeof keyword !== 'string') throw new ObError('invalid_input', 'searchIcons(keyword): keyword must be a string');
      return run('icon.search', { ...on(p), keyword });
    },
    viewport: ([p, opts]) => run('viewport', { ...on(p), ...optObj(opts, 'opts') }),
    export: ([p, opts]) => run('export', { ...on(p), ...optObj(opts, 'opts') }),
    async preview([p, opts]) {
      // The image itself cannot be shown from inside a script; return its size, snapshot and changes.
      const r = await run('board.preview', { ...on(p), ...optObj(opts, 'opts') });
      const { data: _data, ...rest } = r;
      void _data;
      return rest;
    },
    lint: ([p, opts]) => run('board.lint', { ...on(p), ...optObj(opts, 'opts') }),
    batch([p, ops, opts]) {
      if (!Array.isArray(ops)) throw new ObError('invalid_input', 'batch(operations): operations must be an array of { tool, input }');
      const operations = ops.map((op, i) => {
        if (!isObj(op) || typeof op.tool !== 'string') throw new ObError('invalid_input', `batch: operations[${i}] must be { tool, input }`);
        return { tool: toolName(op.tool), ...(op.input !== undefined ? { input: optObj(op.input, `operations[${i}].input`) } : {}) };
      });
      return run('batch', { ...on(p), operations, ...optObj(opts, 'opts') });
    },
    fonts: ([p]) => run('font.list', on(p)),
    registerFont: ([p, i]) => run('font.register', { ...on(p), ...optObj(i, 'input') }),
    styles: ([p, o]) => run('style.list', { ...on(p), ...optObj(o, 'opts') }),
    createStyle: ([p, i]) => run('style.create', { ...on(p), ...optObj(i, 'input') }),
    updateStyle: ([p, i]) => run('style.update', { ...on(p), ...optObj(i, 'input') }),
    deleteStyle: ([p, i]) => run('style.delete', { ...on(p), ...optObj(i, 'input') }),
    applyStyle: ([p, i]) => run('style.apply', { ...on(p), ...optObj(i, 'input') }),
    ui([p, kind, props]) {
      if (typeof kind !== 'string') throw new ObError('invalid_input', 'ui.<component>(props): unknown component');
      return run('ui.create', { ...on(p), ...optObj(props, 'props'), component: kind });
    },
    save: ([p]) => run('board.save', on(p)),
    call([tool, input]) {
      if (typeof tool !== 'string' || tool.length === 0) throw new ObError('invalid_input', 'call(tool, input): tool must be a string');
      const body = optObj(input, 'input');
      const board = options.defaultBoard !== undefined && body.board === undefined ? { board: options.defaultBoard } : {};
      return run(tool, { ...board, ...body });
    },
  };

  return async (method, args) => {
    const fn = Object.hasOwn(methods, method) ? methods[method] : undefined;
    if (!fn) return { ok: false, error: { code: 'unknown_method', message: `ob has no method "${method}"` } };
    try {
      const value = await fn(args);
      return { ok: true, value: value === undefined ? null : value };
    } catch (e) {
      if (e instanceof ObError) {
        return { ok: false, error: { code: e.code, message: e.message, ...(e.issues !== undefined ? { issues: e.issues } : {}) } };
      }
      return { ok: false, error: { code: 'internal', message: e instanceof Error ? e.message : String(e) } };
    }
  };
}

// --- declarations -------------------------------------------------------------------------------

interface Describer {
  describe(name: string): { inputSchema: unknown };
}

/** TypeScript declarations of the sandbox globals (`ob`, `console`), generated from the registry. */
export function buildObDeclarations(registry: Describer, actionNames: string[]): string {
  const docs: ElementDocs = elementDocs(registry);
  const types = docs.types.map((t) => JSON.stringify(t)).join(' | ');
  const common = propLines(docs.common);
  const actions = actionNames.map((a) => JSON.stringify(a)).join(' | ');
  return `type ElementType = ${types};
/** Properties shared by all element types; type-specific ones are listed in the \`elements\` topic. Unlisted keys are rejected by the tool. */
interface ElementInput {
  type: ElementType | (string & {});
${common}
  /** Type-specific properties (text, runs, points, sourceId, targetId, preset, ...). */
  [property: string]: unknown;
}
interface ElementSelector { ids?: string[]; type?: ElementType; filter?: Record<string, unknown>; }
interface QueryOptions extends ElementSelector { limit?: number; offset?: number; cursor?: string; }
interface Page<T> { items: T[]; total: number; offset: number; nextOffset?: number; nextCursor?: string; }
interface Element { id: string; type: ElementType; x: number; y: number; width: number; height: number; style: Record<string, unknown>; [property: string]: unknown; }
interface LintFinding { rule: string; severity: "error" | "warning" | "info"; ids: string[]; message: string; fix?: Record<string, unknown>; }
type StyleKind = "text" | "effect" | "color";
interface StyleDef { name: string; kind: StyleKind; description?: string; props: Record<string, unknown>; uses?: number; }
/** Props for ob.board().ui.<component>(); each component reads the ones it needs. */
interface UiProps {
  x?: number; y?: number;
  /** A frame to put it in (a Layout_Frame arranges it). */
  parentId?: string;
  /** Root frame name. */
  name?: string;
  label?: string; title?: string; text?: string; placeholder?: string; value?: string;
  variant?: ${UI_VARIANTS.map((v) => JSON.stringify(v)).join(' | ')};
  size?: ${UI_SIZES.map((v) => JSON.stringify(v)).join(' | ')};
  width?: number;
  /** Icon name (see searchIcons). */
  icon?: string;
  /** navbar links, tabs, list rows. */
  items?: string[];
  /** Selected index (navbar, tabs). */
  active?: number;
  /** table */
  columns?: string[]; rows?: string[][];
  /** toggle */
  checked?: boolean;
  /** card or navbar button label */
  action?: string;
  /** modal buttons */
  confirm?: string; cancel?: string;
}
interface EdgeSpec { sourceId: string; targetId?: string; toPosition?: { x: number; y: number }; routing?: "straight" | "curved" | "orthogonal"; sourceArrow?: string; targetArrow?: string; strokeStyle?: "solid" | "dashed" | "dotted"; label?: string; }

interface BoardHandle {
  /** Absolute path of the board, or undefined for the active board. */
  readonly path: string | undefined;
  summary(): Promise<{ counts: Record<string, number>; [k: string]: unknown }>;
  query(filter?: QueryOptions): Promise<Page<Element>>;
  /** The element, or null when there is no such id. */
  get(id: string): Promise<Element | null>;
  /** Creates elements (a single element or an array). Resolves to their ids in order; warnings (such as a missing font) are logged. */
  create(elements: ElementInput | ElementInput[]): Promise<string[]>;
  /** Applies the same \`set\` (flat property names, e.g. { x: 10, fill: "#ff0000" }) to every id. */
  update(ids: string | string[], set: Record<string, unknown>): Promise<{ updated: number; ids: string[]; warnings?: string[] }>;
  /** Deletes elements; attached edges go too (listed in \`cascaded\`). */
  remove(ids: string | string[]): Promise<{ deleted: string[]; cascaded: string[] }>;
  /** action: group | ungroup | align | distribute | zorder | duplicate | copy | cut | paste | nudge; opts: ids, alignment, direction, mode, dx, dy, ... */
  arrange(action: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>;
  connect(edges: EdgeSpec | EdgeSpec[]): Promise<{ created: Element[]; ids: string[] }>;
  connect(sourceId: string, targetId: string, opts?: Omit<EdgeSpec, "sourceId" | "targetId">): Promise<{ created: Element[]; ids: string[] }>;
  /** Auto layout of flow nodes. opts: { ids?: string[]; direction?: "TB" | "BT" | "LR" | "RL" }. */
  layout(opts?: { ids?: string[]; direction?: "TB" | "BT" | "LR" | "RL" }): Promise<Record<string, unknown>>;
  importMermaid(text: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>;
  library(): Promise<Record<string, unknown>>;
  /** Inserts a library component by id or name. opts: { x?: number; y?: number }. */
  insertComponent(idOrName: string, opts?: { x?: number; y?: number }): Promise<Record<string, unknown>>;
  /** Design tokens (category: colors | fonts | numbers). Same inputs/results as the token.* actions. */
  tokens(opts?: { category?: string }): Promise<{ tokens: unknown[] }>;
  createToken(input: { category: string; name: string; value: unknown }): Promise<Record<string, unknown>>;
  updateToken(input: { category: string; name: string; value: unknown }): Promise<Record<string, unknown>>;
  renameToken(input: { category: string; name: string; newName: string }): Promise<Record<string, unknown>>;
  deleteToken(input: { category: string; name: string }): Promise<Record<string, unknown>>;
  detachTokens(opts?: { ids?: string[]; category?: string; name?: string }): Promise<{ ids: string[] }>;
  tokenMode(mode: "light" | "dark" | "auto"): Promise<{ mode: string }>;
  /** Components: masters, instances, overrides (component.* actions). Move into/out of Frames: arrange("moveIntoFrame", { ids, targetId }) / arrange("moveOutOfFrame", { ids }). */
  components(): Promise<{ components: unknown[] }>;
  createComponent(input: { ids: string[]; name: string }): Promise<{ id: string; name: string; wrapped: boolean }>;
  removeComponent(id: string): Promise<Record<string, unknown>>;
  createInstance(input: { master: string; x?: number; y?: number; parentId?: string }): Promise<{ id: string; master: string; x: number; y: number }>;
  setOverride(input: { id: string; childId?: string; property: string; value: unknown }): Promise<{ id: string; key: string; property: string }>;
  resetOverride(input: { id: string; childId?: string; property?: string }): Promise<{ id: string; removed: number }>;
  detachInstance(id: string): Promise<{ id: string; children: number }>;
  /** Icon names matching a keyword (up to 50). */
  searchIcons(keyword: string): Promise<{ names: string[] }>;
  /** opts: { action: "set" | "pan" | "zoomToFit" | "zoomToSelection"; x?, y?, zoom?, dx?, dy? }. */
  viewport(opts: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** opts: { format?, scope?: "board" | "selection" | "frame" | "allFrames" | "frames", ids?, frameId?, frameIds?, scale?, padding?, background?, matchTheme?, tokenMode?, embedBoard?, excludeMasters?, path? }; \`frames\` + pdf writes one multi-page PDF of the slides. Without \`path\` base64 data is returned. */
  export(opts?: Record<string, unknown>): Promise<Record<string, unknown>>;
  /**
   * Renders a PNG preview (the image is not returned inside a script; call the board.preview action to see it).
   * opts: { frameId?, ids?, region?, scale?, tokenMode?: "light" | "dark" | "active", compareTo? }.
   * The result has a \`snapshot\` id; pass it later as \`compareTo\` to get \`changes\` (ids added, removed and changed since then).
   */
  preview(opts?: { frameId?: string; ids?: string[]; region?: { x: number; y: number; width: number; height: number }; scale?: 1 | 2 | 3 | 4; tokenMode?: "light" | "dark" | "active"; compareTo?: string }): Promise<{ width: number; height: number; snapshot: string; changes?: { added: string[]; removed: string[]; changed: string[]; truncated: boolean; summary: string } }>;
  /** Design checks (text-overflow, overlap, missing-font, low-contrast, off-grid, inconsistent-spacing, hard-coded-color, ...). Run before finishing a screen. */
  lint(opts?: { ids?: string[]; rules?: string[]; grid?: number; mode?: "light" | "dark"; limit?: number }): Promise<{ findings: LintFinding[]; counts: Record<string, number>; truncated: boolean; checked: number }>;
  /**
   * Runs several actions as one undo step. Short tool names are fine ("element.update").
   * With \`{ continueOnError: true }\` a failing operation is skipped and reported in \`errors\` instead of rolling everything back.
   */
  batch(operations: { tool: string; input?: Record<string, unknown> }[], opts?: { continueOnError?: boolean }): Promise<{ ok: boolean; results: unknown[]; errors?: { index: number; tool: string; code: string; reason: string }[]; [k: string]: unknown }>;
  /** Runs \`fn\` and returns { ok: true, value } or { ok: false, error: { code, message } } instead of throwing. */
  attempt<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: { code: string; message: string } }>;
  /** Fonts available to the board (bundled: Inter, Roboto, Open Sans, Poppins; plus registered fonts). */
  fonts(): Promise<{ bundled: { family: string; weights: number[] }[]; registered: { family: string; weight: number; style: string; assetId: string; metrics: string }[]; generic: string[] }>;
  /** Registers a font file (TTF, OTF, WOFF, WOFF2) from base64 \`data\` so it renders and exports exactly. */
  registerFont(input: { data: string; family?: string; weight?: number; style?: "normal" | "italic" }): Promise<{ family: string; weight: number; style: string; replaced: boolean; warnings: string[]; [k: string]: unknown }>;
  /** Named styles (kind: text | effect | color) with how many elements link each one. */
  styles(opts?: { kind?: StyleKind }): Promise<{ styles: StyleDef[] }>;
  /** Creates a named style. text props: fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, paragraphSpacing, textTransform, textDecoration; effect: shadows, layerBlur, backgroundBlur; color: color, gradient. */
  createStyle(input: { name: string; kind: StyleKind; props: Record<string, unknown>; description?: string }): Promise<StyleDef>;
  /** Merges \`props\` (null removes one; replace: true replaces all), renames with \`newName\`; every linked element follows. */
  updateStyle(input: { name: string; kind: StyleKind; props?: Record<string, unknown>; replace?: boolean; newName?: string; description?: string | null }): Promise<StyleDef>;
  /** Deletes a style; linked elements are unlinked and keep their current values. */
  deleteStyle(input: { name: string; kind: StyleKind }): Promise<{ name: string; kind: StyleKind; unlinked: string[] }>;
  /** Links a style through a slot (text, effect, fill, stroke, textColor); name null unlinks. */
  applyStyle(input: { ids: string[]; slot: "text" | "effect" | "fill" | "stroke" | "textColor"; name: string | null }): Promise<{ ids: string[]; skipped: string[] }>;
  /** Polished, tokenized UI components (Auto Layout frames, Inter, soft shadows, theme tokens). Each resolves to { id (root), ids, tokensCreated }. */
  readonly ui: { [K in ${UI_COMPONENTS.map((c) => JSON.stringify(c)).join(' | ')}]: (props?: UiProps) => Promise<{ id: string; ids: string[]; tokensCreated: string[] }> };
  /** Saves to disk. Pending edits of this script are committed first (they become their own undo step). */
  save(): Promise<{ path: string; saved: boolean }>;
}

declare const ob: {
  /** Open boards and the active one: { boards: { path, dirty }[]; active?: string }. */
  boards(): Promise<{ boards: { path: string; dirty: boolean }[]; active?: string }>;
  /** Handle for a board by path; omit the path for the board given to openboard_execute, else the active board. */
  board(path?: string): BoardHandle;
  /** Escape hatch to any action (see the \`actions\` topic): ob.call("element.query", { ids: [...] }). Throws on tool errors. */
  call(action: ${actions}, input?: Record<string, unknown>): Promise<any>;
};
declare const console: { log(...a: unknown[]): void; info(...a: unknown[]): void; debug(...a: unknown[]): void; warn(...a: unknown[]): void; error(...a: unknown[]): void };
`;
}
