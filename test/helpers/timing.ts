import { expect } from 'vitest';

/**
 * Wall-clock checks for the normal test suite.
 *
 * A single timing on a shared CI runner (many test files in parallel) can be an order of magnitude slower than
 * on a quiet machine, so failing a build on a performance budget makes releases flaky. Instead:
 *
 * - going over `budgetMs` is only a WARNING: it is printed, and on GitHub Actions it becomes a workflow annotation
 *   (`::warning::`) that shows on the run summary without failing the job;
 * - going over `hardLimitMs` (a large multiple of the budget, which only an accidental algorithmic regression
 *   reaches) still fails the test.
 *
 * The strict budgets are measured as medians of several runs by the perf suite (`npm run test:perf`).
 */
export interface TimingBudget {
  /** What was timed, for the message. */
  label: string;
  /** The performance target; exceeding it warns. */
  budgetMs: number;
  /** Exceeding this fails the test. */
  hardLimitMs: number;
}

export function expectWithinBudget(elapsedMs: number, { label, budgetMs, hardLimitMs }: TimingBudget): void {
  expect(elapsedMs, `${label} took ${elapsedMs.toFixed(1)} ms, over the hard limit of ${hardLimitMs} ms`).toBeLessThan(hardLimitMs);
  if (elapsedMs <= budgetMs) return;
  const message = `${label} took ${elapsedMs.toFixed(1)} ms, over its ${budgetMs} ms budget (the test fails only above ${hardLimitMs} ms).`;
  if (process.env['GITHUB_ACTIONS'] === 'true') console.log(`::warning title=Timing budget exceeded::${message}`);
  else console.warn(`[timing warning] ${message}`);
}
