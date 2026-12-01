/**
 * Generates `src/core/text/font-metrics.generated.ts`: real advance widths and vertical metrics of the
 * bundled web fonts (Inter, Roboto, Open Sans, Poppins; weights 400 to 700), read from the
 * exact-pinned `@fontsource/*` devDependencies. The generated module is plain data (no imports), so the
 * Text_Measurer stays pure and deterministic in the Extension Host, webview and code-mode bundles.
 *
 * Widths are in thousandths of an em, for a fixed list of code points (the fonts' Latin subset).
 * Kerning is not applied, so measured widths are within a few percent of browser layout.
 *
 * Usage:
 *   node scripts/gen-font-metrics.mjs           write the module
 *   node scripts/gen-font-metrics.mjs --check   exit 1 when the committed module is stale
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(root, 'src', 'core', 'text', 'font-metrics.generated.ts');
const check = process.argv.includes('--check');

/** Family name -> fontsource package / file prefix. */
export const BUNDLED = [
  { family: 'Inter', pkg: 'inter' },
  { family: 'Roboto', pkg: 'roboto' },
  { family: 'Open Sans', pkg: 'open-sans' },
  { family: 'Poppins', pkg: 'poppins' },
];
export const WEIGHTS = [400, 500, 600, 700];

/** Code points measured: printable ASCII, Latin-1, and the extra characters of the fontsource Latin subset. */
const CODEPOINTS = [];
for (let c = 32; c <= 126; c++) CODEPOINTS.push(c);
for (let c = 160; c <= 255; c++) CODEPOINTS.push(c);
CODEPOINTS.push(0x131, 0x152, 0x153, 0x2c6, 0x2da, 0x2dc);
for (let c = 0x2000; c <= 0x206f; c++) CODEPOINTS.push(c);
CODEPOINTS.push(0x20ac, 0x2122, 0x2191, 0x2193, 0x2212, 0x2215);

const u16 = (b, o) => b.readUInt16BE(o);
const i16 = (b, o) => b.readInt16BE(o);
const u32 = (b, o) => b.readUInt32BE(o);

/** Decompressed sfnt tables of a WOFF 1.0 file, keyed by tag. */
function woffTables(buf) {
  if (buf.toString('latin1', 0, 4) !== 'wOFF') throw new Error('not a WOFF file');
  const numTables = u16(buf, 12);
  const tables = {};
  for (let i = 0; i < numTables; i++) {
    const d = 44 + i * 20;
    const tag = buf.toString('latin1', d, d + 4);
    const offset = u32(buf, d + 4);
    const compLength = u32(buf, d + 8);
    const origLength = u32(buf, d + 12);
    const raw = buf.subarray(offset, offset + compLength);
    tables[tag] = compLength < origLength ? inflateSync(raw) : Buffer.from(raw);
  }
  return tables;
}

/** Code point -> glyph id from a cmap format 4 or 12 Unicode subtable. */
function cmapLookup(cmap) {
  const n = u16(cmap, 2);
  let best;
  for (let i = 0; i < n; i++) {
    const p = u16(cmap, 4 + i * 8);
    const e = u16(cmap, 6 + i * 8);
    const off = u32(cmap, 8 + i * 8);
    const fmt = u16(cmap, off);
    const unicode = (p === 3 && (e === 1 || e === 10)) || p === 0;
    if (!unicode || (fmt !== 4 && fmt !== 12)) continue;
    if (!best || fmt === 12) best = { off, fmt };
  }
  if (!best) throw new Error('no Unicode cmap');
  const { off, fmt } = best;
  if (fmt === 12) {
    const groups = u32(cmap, off + 12);
    return (cp) => {
      for (let g = 0; g < groups; g++) {
        const o = off + 16 + g * 12;
        const start = u32(cmap, o);
        const end = u32(cmap, o + 4);
        if (cp >= start && cp <= end) return u32(cmap, o + 8) + (cp - start);
      }
      return 0;
    };
  }
  const segX2 = u16(cmap, off + 6);
  const ends = off + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  return (cp) => {
    if (cp > 0xffff) return 0;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = u16(cmap, ends + s * 2);
      if (cp > end) continue;
      const start = u16(cmap, starts + s * 2);
      if (cp < start) return 0;
      const delta = i16(cmap, deltas + s * 2);
      const ro = u16(cmap, ranges + s * 2);
      if (ro === 0) return (cp + delta) & 0xffff;
      const g = u16(cmap, ranges + s * 2 + ro + (cp - start) * 2);
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
}

function faceMetrics(tables) {
  const upm = u16(tables.head, 18);
  const ascent = i16(tables.hhea, 4);
  const descent = -i16(tables.hhea, 6);
  const lineGap = i16(tables.hhea, 8);
  const numH = u16(tables.hhea, 34);
  const hmtx = tables.hmtx;
  const advance = (g) => u16(hmtx, Math.min(g, numH - 1) * 4);
  const glyph = cmapLookup(tables.cmap);
  const em = (units) => Math.round((units / upm) * 1000);
  const widths = CODEPOINTS.map((cp) => {
    const g = glyph(cp);
    return g === 0 ? -1 : em(advance(g));
  });
  const lower = [];
  for (let c = 97; c <= 122; c++) lower.push(widths[CODEPOINTS.indexOf(c)]);
  const fallback = Math.round(lower.reduce((a, b) => a + b, 0) / lower.length);
  return { ascent: em(ascent), descent: em(descent), lineGap: em(lineGap), fallback, widths };
}

const faces = {};
for (const { family, pkg } of BUNDLED) {
  faces[family] = {};
  for (const w of WEIGHTS) {
    const file = join(root, 'node_modules', '@fontsource', pkg, 'files', `${pkg}-latin-${w}-normal.woff`);
    faces[family][w] = faceMetrics(woffTables(await readFile(file)));
  }
}

const lines = [
  '// Generated by scripts/gen-font-metrics.mjs from the @fontsource devDependencies. Do not edit.',
  '',
  '/** Code points with measured widths, in table order. */',
  `export const METRIC_CODEPOINTS: readonly number[] = [${CODEPOINTS.join(',')}];`,
  '',
  '/** Vertical metrics and advance widths in thousandths of an em; -1 marks a code point the face lacks. */',
  'export interface GeneratedFaceMetrics {',
  '  ascent: number;',
  '  descent: number;',
  '  lineGap: number;',
  '  /** Average lowercase advance, for code points outside the table. */',
  '  fallback: number;',
  '  widths: readonly number[];',
  '}',
  '',
  '/** Bundled families -> weight -> metrics. */',
  'export const BUNDLED_FONT_METRICS: Readonly<Record<string, Readonly<Record<number, GeneratedFaceMetrics>>>> = {',
];
for (const [family, byWeight] of Object.entries(faces)) {
  lines.push(`  ${JSON.stringify(family)}: {`);
  for (const [w, m] of Object.entries(byWeight)) {
    lines.push(`    ${w}: { ascent: ${m.ascent}, descent: ${m.descent}, lineGap: ${m.lineGap}, fallback: ${m.fallback}, widths: [${m.widths.join(',')}] },`);
  }
  lines.push('  },');
}
lines.push('};', '');
const out = lines.join('\n');

if (check) {
  const current = await readFile(outFile, 'utf8').catch(() => '');
  if (current !== out) {
    console.error('font-metrics.generated.ts is stale; run node scripts/gen-font-metrics.mjs');
    process.exit(1);
  }
  console.log('font-metrics.generated.ts is up to date');
} else {
  await writeFile(outFile, out);
  console.log(`wrote ${outFile} (${Object.keys(faces).length} families x ${WEIGHTS.length} weights, ${CODEPOINTS.length} code points)`);
}
