import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BUNDLED_FONT_METRICS } from './font-metrics.generated';
import { fontFormat, readFontFile } from './font-file';

const decoders = {
  inflate: (b: Uint8Array) => new Uint8Array(inflateSync(b)),
  brotli: (b: Uint8Array) => new Uint8Array(brotliDecompressSync(b)),
};
const file = (pkg: string, name: string): Uint8Array =>
  new Uint8Array(readFileSync(join(__dirname, '..', '..', '..', 'node_modules', '@fontsource', pkg, 'files', name)));

/** Rebuilds a plain TrueType/OpenType file from a WOFF file (no checksums; the reader ignores them). */
function woffToSfnt(woff: Uint8Array): Uint8Array {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  const flavor = v.getUint32(4);
  const n = v.getUint16(12);
  const tables: { tag: number; data: Uint8Array }[] = [];
  for (let i = 0; i < n; i++) {
    const d = 44 + i * 20;
    const off = v.getUint32(d + 4);
    const comp = v.getUint32(d + 8);
    const orig = v.getUint32(d + 12);
    const raw = woff.subarray(off, off + comp);
    tables.push({ tag: v.getUint32(d), data: comp < orig ? decoders.inflate(raw) : raw });
  }
  let size = 12 + n * 16;
  for (const t of tables) size += (t.data.length + 3) & ~3;
  const out = new Uint8Array(size);
  const w = new DataView(out.buffer);
  w.setUint32(0, flavor);
  w.setUint16(4, n);
  let at = 12 + n * 16;
  tables.forEach((t, i) => {
    w.setUint32(12 + i * 16, t.tag);
    w.setUint32(12 + i * 16 + 8, at);
    w.setUint32(12 + i * 16 + 12, t.data.length);
    out.set(t.data, at);
    at += (t.data.length + 3) & ~3;
  });
  return out;
}

describe('readFontFile', () => {
  it('reads family, weight, style and the same metrics as the generated table from WOFF', () => {
    const r = readFontFile(file('inter', 'inter-latin-700-normal.woff'), decoders);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ mime: 'font/woff', family: 'Inter', weight: 700, style: 'normal' });
    expect(r.value.metrics?.widths).toEqual(BUNDLED_FONT_METRICS['Inter']![700]!.widths);
  });

  it('reads TrueType files directly (no decoder needed)', () => {
    const sfnt = woffToSfnt(file('roboto', 'roboto-latin-400-normal.woff'));
    expect(fontFormat(sfnt)).toBe('font/ttf');
    const r = readFontFile(sfnt);
    expect(r.ok && r.value.family).toBe('Roboto');
    expect(r.ok && r.value.metrics?.widths).toEqual(BUNDLED_FONT_METRICS['Roboto']![400]!.widths);
  });

  it('reads WOFF2 family and weight (metrics when hmtx is untransformed)', () => {
    const r = readFontFile(file('poppins', 'poppins-latin-600-normal.woff2'), decoders);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ mime: 'font/woff2', family: 'Poppins', weight: 600 });
    if (r.value.metrics) expect(r.value.metrics.widths).toEqual(BUNDLED_FONT_METRICS['Poppins']![600]!.widths);
  });

  it('explains what is wrong with a file it cannot read', () => {
    expect(readFontFile(new Uint8Array()).ok).toBe(false);
    const png = readFontFile(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]));
    expect(!png.ok && png.error).toContain('not a font file');
    const noDecoder = readFontFile(file('inter', 'inter-latin-400-normal.woff2'));
    expect(!noDecoder.ok && noDecoder.error).toContain('WOFF2 files are not supported here');
    const truncated = readFontFile(file('inter', 'inter-latin-400-normal.woff').subarray(0, 200), decoders);
    expect(truncated.ok).toBe(false);
  });
});
