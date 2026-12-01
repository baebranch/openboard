import { describe, expect, it } from 'vitest';
import { applyStyleToRange, applyValueToRange, htmlToRuns, normalizeRuns, runsToHtml } from './runs';

describe('run color, weight and strikethrough', () => {
  it('round-trips through the editor HTML', () => {
    const runs = [{ text: 'plain ' }, { text: 'red', color: '#ff0000' }, { text: ' semi', fontWeight: 600, bold: true }, { text: ' gone', strike: true }];
    const html = runsToHtml(runs);
    expect(html).toContain('<span data-ob-color="#ff0000">red</span>');
    expect(html).not.toContain('style=');
    expect(htmlToRuns(html)).toEqual(normalizeRuns(runs));
  });

  it('keeps token colors and ignores invalid values from pasted markup', () => {
    expect(htmlToRuns('<span data-ob-color="token:brand">x</span>')).toEqual([{ text: 'x', color: 'token:brand' }]);
    expect(htmlToRuns('<span data-ob-color="red" data-ob-weight="650" style="color:red">x</span>')).toEqual([{ text: 'x' }]);
    expect(htmlToRuns('<del>a</del><strike>b</strike>')).toEqual([{ text: 'ab', strike: true }]);
  });

  it('sets and clears a value on a range, merging equal runs', () => {
    const runs = applyValueToRange([{ text: 'hello world' }], 6, 11, 'color', '#00ff00');
    expect(runs).toEqual([{ text: 'hello ' }, { text: 'world', color: '#00ff00' }]);
    expect(applyValueToRange(runs, 0, 11, 'color', undefined)).toEqual([{ text: 'hello world' }]);
    expect(applyStyleToRange(runs, 0, 5, 'strike', true)[0]).toEqual({ text: 'hello', strike: true });
  });
});
