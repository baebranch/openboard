/**
 * `openboard.batch` (Req 13.6, 13.7, 10.6, 17.4, 17.7): runs 1..500 ordered board operations in ONE
 * `model.transact`, so a failure at index i rolls everything back and exactly one undo entry is
 * recorded on success.
 *
 * The tool is flagged `async` so the registry hands it `ctx.model` without opening a transaction;
 * the handler opens the single transaction itself (so it can turn a rollback into a structured
 * `{ ok: false, error }` result) and calls each sub-tool's synchronous handler directly with a
 * context that shares that transaction. Sub-inputs and outputs are validated with the registry's
 * own compiled validators. Sub-operations run against the batch's board; any `board` in a
 * sub-input is ignored.
 */
import { s } from '../schema/builder';
import type { DefaultToolRegistry, ToolContext, ToolDefinition } from './registry';

export const BATCH_TOOL_NAME = 'openboard.batch';
export const MAX_BATCH_OPERATIONS = 500;
/** Soft target: exceeding it sets `exceededTimeTarget` but never aborts. */
export const BATCH_TIME_TARGET_MS = 5000;

export interface BatchInput {
  board?: string;
  operations: Array<{ tool: string; input?: unknown }>;
  /**
   * When true, a failing operation is skipped (its changes are undone) and reported in `errors`; the other
   * operations still apply, as one undo step. Default false: any failure rolls back the whole batch.
   */
  continueOnError?: boolean;
}

/** One failed operation in a `continueOnError` batch. */
export interface BatchOpError {
  index: number;
  tool: string;
  code: string;
  reason: string;
  issues?: unknown[];
}

const MAX_GEOMETRY_CHANGE_IDS = 500;

export interface GeometryChanges {
  count: number;
  ids: string[];
  truncated: boolean;
}

export interface BatchFailure {
  index: number;
  reason: string;
  issues?: unknown[];
}

export type BatchOutput =
  | {
      ok: true;
      /** One entry per operation; null for an operation that failed in a `continueOnError` batch. */
      results: unknown[];
      /** Operations that failed and were skipped (`continueOnError` only). */
      errors?: BatchOpError[];
      exceededTimeTarget?: boolean;
      geometryChanges?: GeometryChanges;
    }
  | { ok: false; error: BatchFailure };

class OpFailure extends Error {
  constructor(readonly failure: BatchFailure) {
    super(failure.reason);
  }
}

type Resolver = Pick<DefaultToolRegistry, 'resolveTool'>;
type Resolved = NonNullable<ReturnType<Resolver['resolveTool']>>;
interface Step {
  entry: Resolved;
  input: unknown;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const isThenable = (v: unknown): boolean =>
  typeof v === 'object' && v !== null && typeof (v as { then?: unknown }).then === 'function';

/** The structured code of a tool failure, or `handler_error`. */
function errorCode(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : 'handler_error';
}

/** Validates one operation (as planOperations does) without throwing: a Step, or the failure. */
function planOne(registry: Resolver, op: { tool: string; input?: unknown }, index: number): Step | BatchOpError {
  try {
    return planOperations(registry, { operations: [op] })[0]!;
  } catch (e) {
    if (e instanceof OpFailure) {
      return { index, tool: op.tool, code: 'invalid_input', reason: e.failure.reason, ...(e.failure.issues ? { issues: e.failure.issues } : {}) };
    }
    throw e;
  }
}

/** Resolves and validates every operation before the board is touched. Throws OpFailure. */
function planOperations(registry: Resolver, input: Pick<BatchInput, 'operations'>): Step[] {
  return input.operations.map((op, index) => {
    const fail = (reason: string, issues?: unknown[]): never => {
      throw new OpFailure(issues ? { index, reason, issues } : { index, reason });
    };
    if (op.tool === BATCH_TOOL_NAME) return fail('Nested batch operations are not allowed');
    const entry = registry.resolveTool(op.tool);
    if (!entry) return fail(`Unknown tool: ${op.tool}`);
    const { def } = entry;
    if (def.async || def.boardResolution !== 'required-or-active' || def.writesElsewhere) {
      return fail(`Tool ${op.tool} cannot run inside a batch (async or non-board tools are not supported)`);
    }
    const stepInput = op.input ?? {};
    const checked = entry.validateInput(stepInput);
    if (!checked.ok) return fail(`Invalid input for ${op.tool}`, checked.issues);
    return { entry, input: stepInput };
  });
}

export function createBatchTool(registry: Resolver): ToolDefinition<BatchInput, BatchOutput> {
  return {
    name: BATCH_TOOL_NAME,
    description:
      'Run 1 to 500 board tool operations in order as one single-undo step. By default it is atomic: if any operation fails, nothing is applied and the failing index and reason are returned. With `continueOnError: true`, a failing operation is skipped (only its own changes are undone), the rest apply, and `errors` lists each failure with its index, tool, code and reason (which names the element and property); its `results` entry is null. Nested batches and async tools (export, preview, lint) are not allowed.',
    inputSchema: s.object({
      board: s.opt(s.string()),
      operations: s.array(s.object({ tool: s.string(), input: s.opt(s.object({})) }), {
        minItems: 1,
        maxItems: MAX_BATCH_OPERATIONS,
      }),
      continueOnError: s.opt(s.boolean()),
    }),
    outputSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        results: { type: 'array', items: {} },
        errors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'integer' },
              tool: { type: 'string' },
              code: { type: 'string' },
              reason: { type: 'string' },
              issues: { type: 'array', items: {} },
            },
            required: ['index', 'tool', 'code', 'reason'],
          },
        },
        exceededTimeTarget: { type: 'boolean' },
        geometryChanges: {
          type: 'object',
          properties: {
            count: { type: 'integer' },
            ids: { type: 'array', items: { type: 'string' } },
            truncated: { type: 'boolean' },
          },
        },
        error: {
          type: 'object',
          properties: {
            index: { type: 'integer' },
            reason: { type: 'string' },
            issues: { type: 'array', items: {} },
          },
          required: ['index', 'reason'],
        },
      },
      required: ['ok'],
    },
    // Destructive when any sub-operation is (see confirm.ts isDestructiveInvocation); the static
    // flag stays false so non-destructive batches need no confirmation.
    boardResolution: 'required-or-active',
    async: true,
    async handler(ctx: ToolContext, input: BatchInput): Promise<BatchOutput> {
      const model = ctx.model;
      if (!model) return { ok: false, error: { index: 0, reason: 'No board is available for this tool' } };
      if (input.continueOnError) return runTolerant(registry, model, input);

      let plan: Step[];
      try {
        plan = planOperations(registry, input);
      } catch (e) {
        if (e instanceof OpFailure) return { ok: false, error: e.failure };
        throw e;
      }

      const start = now();
      model.takeLastDerivedIds(); // clear stale ids from earlier calls
      try {
        const results = await model.serialQueue.run(() =>
          model.transact(BATCH_TOOL_NAME, (tx) => {
            const out: unknown[] = [];
            plan.forEach((step, index) => {
              const name = step.entry.def.name;
              let result: unknown;
              try {
                result = step.entry.def.handler({ model, tx, toolName: name }, step.input);
              } catch (e) {
                throw new OpFailure({ index, reason: e instanceof Error ? e.message : String(e) });
              }
              if (isThenable(result)) {
                throw new OpFailure({ index, reason: `Tool ${name} returned a promise inside a batch` });
              }
              const checked = step.entry.validateOutput(result);
              if (!checked.ok) {
                throw new OpFailure({ index, reason: `Output of ${name} violates its outputSchema`, issues: checked.issues });
              }
              out.push(result);
            });
            return out;
          }),
        );
        // The derived pass runs once, when the batch's single transaction commits, so the ids are
        // reported once for the whole batch (and drained here so they cannot leak into later calls).
        const derived = [...model.takeLastDerivedIds()].sort();
        const ok: BatchOutput = { ok: true, results };
        if (derived.length > 0) {
          ok.geometryChanges = {
            count: derived.length,
            ids: derived.slice(0, MAX_GEOMETRY_CHANGE_IDS),
            truncated: derived.length > MAX_GEOMETRY_CHANGE_IDS,
          };
        }
        if (now() - start > BATCH_TIME_TARGET_MS) ok.exceededTimeTarget = true;
        return ok;
      } catch (e) {
        if (e instanceof OpFailure) return { ok: false, error: e.failure };
        // Commit-time failure (e.g. invariant violation): the whole batch was rolled back.
        return {
          ok: false,
          error: { index: input.operations.length - 1, reason: e instanceof Error ? e.message : String(e) },
        };
      }
    },
  };
}

/**
 * `continueOnError`: every operation runs in its own transaction, so a failure undoes only that
 * operation. The successful ones are merged into one undo step: inside an open scope (code mode,
 * an MCP session) they simply join it; otherwise the batch opens and commits a scope of its own.
 */
async function runTolerant(registry: Resolver, model: NonNullable<ToolContext['model']>, input: BatchInput): Promise<BatchOutput> {
  const start = now();
  const ownScope = !model.hasScope;
  model.takeLastDerivedIds();
  const results: unknown[] = [];
  const errors: BatchOpError[] = [];
  const derived = new Set<string>();
  await model.serialQueue.run(() => {
    if (ownScope) model.beginScope(BATCH_TOOL_NAME);
    try {
      input.operations.forEach((op, index) => {
        const step = planOne(registry, op, index);
        if (!('entry' in step)) {
          errors.push(step);
          results.push(null);
          return;
        }
        const name = step.entry.def.name;
        try {
          const result = model.transact(name, (tx) => {
            const out = step.entry.def.handler({ model, tx, toolName: name }, step.input);
            if (isThenable(out)) throw new OpFailure({ index, reason: `Tool ${name} returned a promise inside a batch` });
            const checked = step.entry.validateOutput(out);
            if (!checked.ok) throw new OpFailure({ index, reason: `Output of ${name} violates its outputSchema`, issues: checked.issues });
            return out;
          });
          for (const id of model.takeLastDerivedIds()) derived.add(id);
          results.push(result);
        } catch (e) {
          const failure = e instanceof OpFailure ? e.failure : undefined;
          errors.push({
            index,
            tool: op.tool,
            code: failure ? 'invalid_output' : errorCode(e),
            reason: failure?.reason ?? (e instanceof Error ? e.message : String(e)),
            ...(failure?.issues ? { issues: failure.issues } : {}),
          });
          results.push(null);
        }
      });
    } finally {
      if (ownScope) model.commitScope();
    }
  });
  const ok: BatchOutput = { ok: true, results };
  if (errors.length > 0) ok.errors = errors;
  if (derived.size > 0) {
    const ids = [...derived].sort();
    ok.geometryChanges = { count: ids.length, ids: ids.slice(0, MAX_GEOMETRY_CHANGE_IDS), truncated: ids.length > MAX_GEOMETRY_CHANGE_IDS };
  }
  if (now() - start > BATCH_TIME_TARGET_MS) ok.exceededTimeTarget = true;
  return ok;
}

export function registerBatchTool(registry: Pick<DefaultToolRegistry, 'register' | 'resolveTool'>): void {
  registry.register(createBatchTool(registry));
}
