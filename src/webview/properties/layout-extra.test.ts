import { describe, expect, it } from 'vitest';
import type { FrameElement } from '../../core/model';
import { buildLayoutExtraCommit, layoutExtraValue } from './layout-model';

const frame = (id: string, layout?: Record<string, unknown>): FrameElement =>
  ({
    id,
    type: 'frame',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    rotation: 0,
    name: 'F',
    style: { fill: 'theme:default', stroke: 'theme:default', strokeWidth: 1, strokeStyle: 'solid', opacity: 100, cornerRadius: 0 },
    ...(layout
      ? { layout: { direction: 'horizontal', gap: 8, padding: { top: 0, right: 0, bottom: 0, left: 0 }, mainAlign: 'start', crossAlign: 'start', ...layout } }
      : {}),
  }) as unknown as FrameElement;

describe('layout wrap / grid / row gap panel commits', () => {
  it('reads shared values and reports mixed ones', () => {
    expect(layoutExtraValue([frame('a', {})], 'mode')).toBe('stack');
    expect(layoutExtraValue([frame('a', { mode: 'grid', columns: 3 })], 'columns')).toBe('3');
    expect(layoutExtraValue([frame('a', { wrap: true }), frame('b', {})], 'wrap')).toBeUndefined();
  });

  it('switching to grid adds a column count; back to stack removes the mode', () => {
    const r = buildLayoutExtraCommit([frame('a', {})], 'mode', 'grid');
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.op.input['set'] as any).layout).toMatchObject({ mode: 'grid', columns: 2 });
    const back = buildLayoutExtraCommit([frame('a', { mode: 'grid', columns: 2 })], 'mode', 'stack');
    expect(back.ok && (back.op.input['set'] as any).layout.mode).toBe(undefined);
  });

  it('validates columns, row gap and wrap, and clears with empty text', () => {
    expect(buildLayoutExtraCommit([frame('a', { mode: 'grid', columns: 2 })], 'columns', '0').ok).toBe(false);
    expect(buildLayoutExtraCommit([frame('a', { mode: 'grid', columns: 2 })], 'columns', '').ok).toBe(false);
    expect(buildLayoutExtraCommit([frame('a', {})], 'rowGap', '2000').ok).toBe(false);
    const gap = buildLayoutExtraCommit([frame('a', { rowGap: 4 })], 'rowGap', '');
    expect(gap.ok && 'rowGap' in (gap.op.input['set'] as any).layout).toBe(false);
    const wrap = buildLayoutExtraCommit([frame('a', {})], 'wrap', 'true');
    expect(wrap.ok && (wrap.op.input['set'] as any).layout.wrap).toBe(true);
    expect(buildLayoutExtraCommit([frame('a')], 'wrap', 'true').ok).toBe(false);
  });
});
