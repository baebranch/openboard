import { describe, expect, it } from 'vitest';
import { BUNDLED_FONT_METRICS, METRIC_CODEPOINTS } from './font-metrics.generated';
import { cssFontStack, fontStatus, matchWeight, missingFontMessage, resolveFontMetrics } from './fonts';
import { ELLIPSIS, fitText, layoutText, textLayoutFor, transformText } from './layout';
import { measure } from './measure';

const interA = BUNDLED_FONT_METRICS['Inter']![400]!.widths[METRIC_CODEPOINTS.indexOf(65)]! / 1000;
const plain = (text: string) => [{ text }];

describe('font catalog', () => {
  it('matches weights like CSS font matching', () => {
    const w = [400, 500, 600, 700];
    expect(matchWeight(w, 400)).toBe(400);
    expect(matchWeight(w, 300)).toBe(400);
    expect(matchWeight(w, 450)).toBe(500);
    expect(matchWeight(w, 800)).toBe(700);
    expect(matchWeight([300, 700], 500)).toBe(300);
    expect(matchWeight([], 400)).toBeUndefined();
  });

  it('resolves bundled metrics case-insensitively and nothing for unknown families', () => {
    expect(resolveFontMetrics('inter', 400)?.advance(65)).toBeCloseTo(interA);
    expect(resolveFontMetrics('"Open Sans"', 700)).toBeDefined();
    expect(resolveFontMetrics('Comic Neue', 400)).toBeUndefined();
  });

  it('prefers registered metrics over bundled ones', () => {
    const widths = METRIC_CODEPOINTS.map(() => 500);
    const m = resolveFontMetrics('Inter', 400, [{ family: 'Inter', weight: 400, style: 'normal', metrics: { ascent: 900, descent: 200, lineGap: 0, fallback: 500, widths } }]);
    expect(m?.advance(65)).toBe(0.5);
  });

  it('never leaves a stack without a sans-serif fallback', () => {
    expect(cssFontStack('sans-serif')).toBe('sans-serif');
    expect(cssFontStack('Inter')).toBe("'Inter', sans-serif");
    expect(cssFontStack('Foo, serif')).toBe("'Foo', serif");
    expect(cssFontStack('Foo, Bar')).toBe("'Foo', 'Bar', sans-serif");
    expect(cssFontStack('')).toBe('sans-serif');
    expect(cssFontStack("Evil'</style>")).not.toMatch(/'<\/style>|''/);
  });

  it('reports font availability', () => {
    expect(fontStatus('serif')).toBe('generic');
    expect(fontStatus('Poppins')).toBe('bundled');
    expect(fontStatus('Brand Sans', [{ family: 'brand sans' }])).toBe('registered');
    expect(fontStatus('Arial')).toBe('unknown');
    expect(fontStatus('Arial', [], ['Arial'])).toBe('installed');
    expect(fontStatus('Nope', [], ['Arial'])).toBe('missing');
    expect(fontStatus('Nope, sans-serif', [], ['Arial'])).toBe('missing');
    expect(missingFontMessage('Nope', 'missing')).toContain('Inter');
    expect(missingFontMessage('Arial', 'installed')).toBeUndefined();
  });
});

describe('layoutText', () => {
  it('keeps the synthetic measurement of families without metrics', () => {
    const r = measure({ text: 'ab cd', fontFamily: 'sans-serif', fontSize: 10, availableWidth: Infinity });
    expect(r.ok && r.value.widestLine).toBeCloseTo((0.55 * 4 + 0.28) * 10);
    expect(r.ok && r.value.height).toBeCloseTo(12);
    expect(r.ok && r.value.approximate).toBe(true);
    // Legacy baseline: 1.0 em below the line top at line height 1.2.
    expect(layoutText({ runs: plain('x'), fontFamily: 'sans-serif', fontSize: 20, width: Infinity }).baseline).toBeCloseTo(20);
  });

  it('measures bundled fonts with their real advance widths', () => {
    const l = layoutText({ runs: plain('AA'), fontFamily: 'Inter', fontSize: 100, width: Infinity });
    expect(l.approximate).toBe(false);
    expect(l.widestLine).toBeCloseTo(2 * interA * 100);
    // Heavier weights are wider in Inter.
    const bold = layoutText({ runs: [{ text: 'AA', fontWeight: 700 }], fontFamily: 'Inter', fontSize: 100, width: Infinity });
    expect(bold.widestLine).toBeGreaterThan(l.widestLine);
  });

  it('adds letter spacing after every character', () => {
    const base = layoutText({ runs: plain('AA'), fontFamily: 'Inter', fontSize: 100, width: Infinity });
    const spaced = layoutText({ runs: plain('AA'), fontFamily: 'Inter', fontSize: 100, width: Infinity, letterSpacing: 5 });
    expect(spaced.widestLine).toBeCloseTo(base.widestLine + 10);
  });

  it('applies line height and paragraph spacing', () => {
    const l = layoutText({ runs: plain('a\nb\nc'), fontFamily: 'Inter', fontSize: 10, width: Infinity, lineHeight: 2, paragraphSpacing: 5 });
    expect(l.lines.map((x) => x.top)).toEqual([0, 25, 50]);
    expect(l.height).toBe(70);
    expect(l.lineBox).toBe(20);
  });

  it('wraps at word boundaries and reports source offsets of every line', () => {
    const text = 'one two three four';
    const l = layoutText({ runs: plain(text), fontFamily: 'Inter', fontSize: 10, width: 40 });
    expect(l.lines.length).toBeGreaterThan(1);
    for (const line of l.lines) {
      const first = line.runs.map((r) => r.text).join('')[0]!;
      expect(text[line.start]).toBe(first);
      expect(line.width).toBeLessThanOrEqual(40 + 1e-9);
    }
  });

  it('cuts at maxLines with an ellipsis that fits the width', () => {
    const l = layoutText({ runs: plain('alpha beta gamma delta epsilon zeta'), fontFamily: 'Inter', fontSize: 10, width: 50, maxLines: 2 });
    expect(l.truncated).toBe(true);
    expect(l.lines).toHaveLength(2);
    const last = l.lines[1]!.runs.map((r) => r.text).join('');
    expect(last.endsWith(ELLIPSIS)).toBe(true);
    expect(l.lines[1]!.width).toBeLessThanOrEqual(50 + 1e-9);
    expect(layoutText({ runs: plain('a\nb'), fontFamily: 'Inter', fontSize: 10, width: Infinity, maxLines: 5 }).truncated).toBe(false);
  });

  it('transforms case one code point at a time, so offsets stay aligned', () => {
    expect(transformText('hello wide world', 'capitalize')).toBe('Hello Wide World');
    expect(transformText('straße', 'uppercase')).toBe('STRAßE');
    const l = layoutText({ runs: plain('ab'), fontFamily: 'Inter', fontSize: 10, width: Infinity, textTransform: 'uppercase' });
    expect(l.lines[0]!.runs[0]!.text).toBe('AB');
  });

  it('keeps run styling on wrapped lines', () => {
    const l = layoutText({ runs: [{ text: 'red ', color: '#ff0000' }, { text: 'and bold', bold: true }], fontFamily: 'Inter', fontSize: 10, width: 25 });
    const runs = l.lines.flatMap((x) => x.runs);
    expect(runs.some((r) => r.color === '#ff0000')).toBe(true);
    expect(runs.some((r) => r.bold)).toBe(true);
  });

  it('shrinks to fit the box', () => {
    const input = { runs: plain('a long line of text'), fontFamily: 'Inter', fontSize: 40, width: Infinity };
    const fit = fitText(input, { width: 100, height: 100 });
    expect(fit.fontSize).toBeLessThan(40);
    expect(fit.widestLine).toBeLessThanOrEqual(100);
    expect(fitText(input, { width: 10_000, height: 100 }).fontSize).toBe(40);
  });

  it('lays out an element with its padding and wrap width', () => {
    const t = { runs: plain('one two three'), fontFamily: 'Inter', fontSize: 10, align: 'left' as const, textWrap: 'wrap' as const };
    const narrow = textLayoutFor({ width: 40, height: 100 }, t, 8, 'Inter');
    const wide = textLayoutFor({ width: 40, height: 100 }, t, 0, 'Inter');
    expect(narrow.lines.length).toBeGreaterThanOrEqual(wide.lines.length);
  });
});
