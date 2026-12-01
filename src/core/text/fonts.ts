/**
 * Font catalog for the core: which families are bundled (Inter, Roboto, Open Sans, Poppins), their real
 * metrics, metrics of fonts registered with a board, CSS font stacks that never fall back to serif, and
 * font availability for warnings. Pure; no font files are read here.
 */
import { BUNDLED_FONT_METRICS, METRIC_CODEPOINTS, type GeneratedFaceMetrics } from './font-metrics.generated';

/** Families shipped with OpenBoard; they render the same on every machine and in every export. */
export const BUNDLED_FONT_FAMILIES: readonly string[] = Object.keys(BUNDLED_FONT_METRICS);
/** Weights shipped for every bundled family. */
export const BUNDLED_FONT_WEIGHTS: readonly number[] = [400, 500, 600, 700];
/** CSS generic families: always available, never warned about. */
export const GENERIC_FONT_FAMILIES: readonly string[] = ['sans-serif', 'serif', 'monospace', 'system-ui', 'cursive', 'fantasy', 'ui-sans-serif', 'ui-serif', 'ui-monospace'];

/** Real metrics of one face: vertical metrics in em, advance width per code point in em. */
export interface FontMetrics {
  /** Ascent above the baseline, in em. */
  ascent: number;
  /** Descent below the baseline (positive), in em. */
  descent: number;
  /** Advance width in em for a code point, or undefined when the face lacks it. */
  advance(codePoint: number): number | undefined;
  /** Width in em for code points the face lacks (the browser uses a fallback font for them). */
  fallback: number;
}

/**
 * Metrics stored with a font registered on a board (see `BoardDocument.fonts`): widths in thousandths
 * of an em for the same code points as the bundled table (`METRIC_CODEPOINTS`), -1 for missing glyphs.
 */
export interface StoredFontMetrics {
  ascent: number;
  descent: number;
  lineGap: number;
  fallback: number;
  widths: readonly number[];
}

const CP_INDEX = new Map<number, number>(METRIC_CODEPOINTS.map((cp, i) => [cp, i]));

/** Wraps a stored or generated table as FontMetrics. */
export function metricsFromTable(t: GeneratedFaceMetrics | StoredFontMetrics): FontMetrics {
  return {
    ascent: t.ascent / 1000,
    descent: t.descent / 1000,
    fallback: t.fallback / 1000,
    advance(cp) {
      const i = CP_INDEX.get(cp);
      if (i === undefined) return undefined;
      const w = t.widths[i];
      return w === undefined || w < 0 ? undefined : w / 1000;
    },
  };
}

const norm = (family: string): string => family.trim().replace(/^["']|["']$/g, '').toLowerCase();

const BUNDLED_BY_NAME = new Map(BUNDLED_FONT_FAMILIES.map((f) => [norm(f), f]));

/** The canonical bundled family name for `family` (case-insensitive), or undefined. */
export function bundledFamily(family: string): string | undefined {
  return BUNDLED_BY_NAME.get(norm(family));
}

export function isGenericFamily(family: string): boolean {
  return GENERIC_FONT_FAMILIES.includes(norm(family));
}

/**
 * CSS font matching for weights (CSS Fonts 4, 5.2): the requested weight if available; for 400 then 500
 * and for 500 then 400; below 400 lighter weights first; above 500 heavier weights first.
 */
export function matchWeight(available: readonly number[], desired: number): number | undefined {
  if (available.length === 0) return undefined;
  if (available.includes(desired)) return desired;
  const sorted = [...available].sort((a, b) => a - b);
  const lighter = sorted.filter((w) => w < desired).reverse();
  const heavier = sorted.filter((w) => w > desired);
  if (desired >= 400 && desired <= 500) {
    const between = heavier.filter((w) => w <= 500);
    return between[0] ?? lighter[0] ?? heavier[0];
  }
  if (desired < 400) return lighter[0] ?? heavier[0];
  return heavier[0] ?? lighter[0];
}

/** A font file that can be embedded in an export (`@font-face` with a data URL). */
export interface FontFaceData {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  /** font/woff2, font/woff, font/ttf or font/otf. */
  mime: string;
  /** Base64 file bytes. */
  data: string;
}

/** A font registered with a board: its family, weight, style and stored metrics. */
export interface RegisteredFontInfo {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  metrics?: StoredFontMetrics;
}

const bundledCache = new Map<string, FontMetrics>();

/** Real metrics for `family` at `weight`: a registered face first, then a bundled one; undefined otherwise. */
export function resolveFontMetrics(
  family: string,
  weight: number,
  registered: readonly RegisteredFontInfo[] = [],
): FontMetrics | undefined {
  const key = norm(family);
  const own = registered.filter((f) => norm(f.family) === key && f.style === 'normal' && f.metrics);
  if (own.length > 0) {
    const w = matchWeight(own.map((f) => f.weight), weight);
    const face = own.find((f) => f.weight === w);
    if (face?.metrics) return metricsFromTable(face.metrics);
  }
  const bundled = bundledFamily(family);
  if (!bundled) return undefined;
  const byWeight = BUNDLED_FONT_METRICS[bundled]!;
  const w = matchWeight(Object.keys(byWeight).map(Number), weight)!;
  const cacheKey = `${bundled}:${w}`;
  let m = bundledCache.get(cacheKey);
  if (!m) {
    m = metricsFromTable(byWeight[w]!);
    bundledCache.set(cacheKey, m);
  }
  return m;
}

/**
 * CSS `font-family` value for a family name: quoted, followed by `sans-serif`, so a missing font falls
 * back to a sans-serif face instead of the browser's serif default. Generic names pass through.
 */
export function cssFontStack(family: string): string {
  const f = family.trim();
  if (f === '') return 'sans-serif';
  if (isGenericFamily(f)) return f;
  // A list the author wrote (`Foo, Bar, serif`) is kept, with sans-serif added when it has no generic.
  if (f.includes(',')) {
    const parts = f.split(',').map((p) => p.trim()).filter((p) => p !== '');
    const hasGeneric = parts.some((p) => isGenericFamily(p));
    return [...parts.map((p) => (isGenericFamily(p) ? p : quote(p))), ...(hasGeneric ? [] : ['sans-serif'])].join(', ');
  }
  return `${quote(f)}, sans-serif`;
}

function quote(name: string): string {
  const bare = name.replace(/^["']|["']$/g, '').replace(/["\\]/g, '');
  return `'${bare.replace(/'/g, '')}'`;
}

export type FontStatus = 'generic' | 'bundled' | 'registered' | 'installed' | 'missing' | 'unknown';

/**
 * Whether `family` will render as written. `installed` is the machine's installed family list when known;
 * without it a family that is neither bundled, registered nor generic is `unknown`.
 */
export function fontStatus(
  family: string,
  registered: readonly Pick<RegisteredFontInfo, 'family'>[] = [],
  installed?: readonly string[],
): FontStatus {
  const f = family.trim();
  if (f.includes(',')) {
    // A stack renders as its first available family; report on the first one that is not generic.
    const first = f.split(',').map((p) => p.trim()).find((p) => p !== '' && !isGenericFamily(p));
    return first === undefined ? 'generic' : fontStatus(first, registered, installed);
  }
  if (isGenericFamily(f)) return 'generic';
  if (bundledFamily(f)) return 'bundled';
  const key = norm(f);
  if (registered.some((r) => norm(r.family) === key)) return 'registered';
  if (!installed) return 'unknown';
  return installed.some((i) => norm(i) === key) ? 'installed' : 'missing';
}

/** Warning text for a family that will not render as written, or undefined when it will. */
export function missingFontMessage(family: string, status: FontStatus): string | undefined {
  if (status !== 'missing') return undefined;
  return (
    `font "${family}" is not available: it is not bundled, registered with the board, or installed, so text renders with sans-serif. ` +
    `Use a bundled font (${BUNDLED_FONT_FAMILIES.join(', ')}) or register the font file with font.register.`
  );
}
