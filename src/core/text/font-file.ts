/**
 * Reads a font file registered with a board (TrueType, OpenType, WOFF or WOFF2): its format, family,
 * weight, style and the real metrics the Text_Measurer uses. Pure apart from decompression, which is
 * injected (`FontDecoders`), so the core needs no zlib or brotli of its own.
 *
 * Only the tables needed are read: name, OS/2, head, hhea, hmtx, cmap. Every offset is bounds-checked;
 * a malformed file yields an error, never an exception or a huge allocation.
 */
import type { FontAssetMime } from '../model/types';
import { METRIC_CODEPOINTS } from './font-metrics.generated';
import type { StoredFontMetrics } from './fonts';

/** Decompressors the host provides (Node `zlib`). Without them only TTF and OTF files can be read. */
export interface FontDecoders {
  /** zlib (WOFF 1.0 tables). */
  inflate?(bytes: Uint8Array): Uint8Array;
  /** Brotli (WOFF2 table stream). */
  brotli?(bytes: Uint8Array): Uint8Array;
}

export interface FontFileInfo {
  mime: FontAssetMime;
  family: string;
  /** usWeightClass rounded to a multiple of 100 (100 to 900). */
  weight: number;
  style: 'normal' | 'italic';
  /** Undefined when the metrics could not be read (for example a WOFF2 file with a transformed hmtx). */
  metrics?: StoredFontMetrics;
}

export type FontFileResult = { ok: true; value: FontFileInfo } | { ok: false; error: string };

/** Largest font file accepted for registration. */
export const MAX_FONT_BYTES = 10 * 1024 * 1024;

const u8 = (b: Uint8Array, o: number): number => (o < b.length && o >= 0 ? b[o]! : -1);
const u16 = (b: Uint8Array, o: number): number => (o >= 0 && o + 2 <= b.length ? (b[o]! << 8) | b[o + 1]! : -1);
const i16 = (b: Uint8Array, o: number): number => {
  const v = u16(b, o);
  return v < 0 ? 0 : v > 0x7fff ? v - 0x10000 : v;
};
const u32 = (b: Uint8Array, o: number): number =>
  o >= 0 && o + 4 <= b.length ? ((b[o]! << 24) >>> 0) + (b[o + 1]! << 16) + (b[o + 2]! << 8) + b[o + 3]! : -1;
const tagOf = (b: Uint8Array, o: number): string => String.fromCharCode(u8(b, o), u8(b, o + 1), u8(b, o + 2), u8(b, o + 3));

// --- name table ----------------------------------------------------------------------------------

const NAME_TYPOGRAPHIC_FAMILY = 16;
const NAME_FAMILY = 1;
const LANG_EN_US = 0x0409;

function utf16be(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i]! << 8) | b[i + 1]!);
  return s;
}

function latin1(b: Uint8Array): string {
  let s = '';
  for (const c of b) s += String.fromCharCode(c);
  return s;
}

/**
 * Picks the family name from a `name` table: the typographic family (ID 16) before the legacy
 * family (ID 1), Windows/Unicode US-English before other languages, Unicode before Mac Roman.
 */
export function familyFromNameTable(table: Uint8Array): string | undefined {
  const count = u16(table, 2);
  const stringOffset = u16(table, 4);
  if (count < 0 || stringOffset < 0) return undefined;
  let best: { text: string; rank: number } | undefined;
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    const platform = u16(table, r);
    const encoding = u16(table, r + 2);
    const language = u16(table, r + 4);
    const nameId = u16(table, r + 6);
    const length = u16(table, r + 8);
    const offset = u16(table, r + 10);
    if (offset < 0) break;
    if (nameId !== NAME_TYPOGRAPHIC_FAMILY && nameId !== NAME_FAMILY) continue;
    const start = stringOffset + offset;
    if (length <= 0 || start + length > table.length) continue;
    const bytes = table.subarray(start, start + length);
    let text: string;
    let rank: number;
    if (platform === 3 && (encoding === 1 || encoding === 10)) {
      text = utf16be(bytes);
      rank = language === LANG_EN_US ? 0 : 2;
    } else if (platform === 0) {
      text = utf16be(bytes);
      rank = 1;
    } else if (platform === 1 && encoding === 0) {
      text = latin1(bytes);
      rank = language === 0 ? 3 : 4;
    } else {
      continue;
    }
    if (nameId === NAME_FAMILY) rank += 10;
    text = text.replace(/\u0000/g, '').trim();
    if (text === '') continue;
    if (!best || rank < best.rank) best = { text, rank };
  }
  return best?.text;
}

// --- containers ----------------------------------------------------------------------------------

type Tables = Map<string, Uint8Array>;

const WANTED = new Set(['name', 'OS/2', 'head', 'hhea', 'hmtx', 'cmap']);
const MAX_TABLES = 512;

/** Detects the container from the first bytes. */
export function fontFormat(bytes: Uint8Array): FontAssetMime | undefined {
  const sig = u32(bytes, 0);
  if (sig === 0x774f4632) return 'font/woff2';
  if (sig === 0x774f4646) return 'font/woff';
  if (sig === 0x4f54544f) return 'font/otf';
  if (sig === 0x00010000 || sig === 0x74727565) return 'font/ttf';
  return undefined;
}

function sfntTables(b: Uint8Array): Tables | string {
  const n = u16(b, 4);
  if (n <= 0 || n > MAX_TABLES) return 'the font has no table directory';
  const out: Tables = new Map();
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16;
    const tag = tagOf(b, r);
    const offset = u32(b, r + 8);
    const length = u32(b, r + 12);
    if (offset < 0 || length < 0 || offset + length > b.length) return `table ${tag} lies outside the file`;
    if (WANTED.has(tag)) out.set(tag, b.subarray(offset, offset + length));
  }
  return out;
}

function woffTables(b: Uint8Array, dec: FontDecoders): Tables | string {
  const n = u16(b, 12);
  if (n <= 0 || n > MAX_TABLES) return 'the WOFF file has no table directory';
  const out: Tables = new Map();
  for (let i = 0; i < n; i++) {
    const d = 44 + i * 20;
    const tag = tagOf(b, d);
    const offset = u32(b, d + 4);
    const comp = u32(b, d + 8);
    const orig = u32(b, d + 12);
    if (offset < 0 || comp < 0 || orig < 0 || offset + comp > b.length || orig > MAX_FONT_BYTES * 4) return `table ${tag} lies outside the file`;
    if (!WANTED.has(tag)) continue;
    const raw = b.subarray(offset, offset + comp);
    if (comp < orig) {
      if (!dec.inflate) return 'compressed WOFF files are not supported here; use a TTF or OTF file instead';
      out.set(tag, dec.inflate(raw));
    } else out.set(tag, raw);
  }
  return out;
}

/** WOFF2 known-table tags by index (WOFF2 spec, 5.1). */
const WOFF2_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT',
  'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
  'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar',
  'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];

function base128(b: Uint8Array, pos: { o: number }): number {
  let v = 0;
  for (let i = 0; i < 5; i++) {
    const byte = u8(b, pos.o++);
    if (byte < 0 || (i === 0 && byte === 0x80)) return -1;
    v = v * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return v;
  }
  return -1;
}

/** WOFF2 tables; a transformed hmtx is reported as missing (the metrics are then approximate). */
function woff2Tables(b: Uint8Array, dec: FontDecoders): Tables | string {
  // Hosts without a Brotli decoder (the web demo) cannot read WOFF2 at all.
  if (!dec.brotli) return 'WOFF2 files are not supported here; use a TTF, OTF or WOFF file instead';
  if (u32(b, 4) === 0x74746366) return 'font collections are not supported';
  const brotli = dec.brotli;
  const n = u16(b, 12);
  const compressed = u32(b, 20);
  if (n <= 0 || n > MAX_TABLES || compressed < 0) return 'the WOFF2 file has no table directory';
  const pos = { o: 48 };
  const dir: { tag: string; length: number; transformed: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const flags = u8(b, pos.o++);
    if (flags < 0) return 'the WOFF2 table directory is truncated';
    const idx = flags & 0x3f;
    let tag: string;
    if (idx === 63) {
      tag = tagOf(b, pos.o);
      pos.o += 4;
    } else tag = WOFF2_TAGS[idx] ?? '????';
    const version = (flags >> 6) & 3;
    const orig = base128(b, pos);
    if (orig < 0) return 'the WOFF2 table directory is malformed';
    const nullTransform = tag === 'glyf' || tag === 'loca' ? version === 3 : version === 0;
    let length = orig;
    if (!nullTransform) {
      length = base128(b, pos);
      if (length < 0) return 'the WOFF2 table directory is malformed';
    }
    dir.push({ tag, length, transformed: !nullTransform });
  }
  if (pos.o + compressed > b.length) return 'the WOFF2 data is truncated';
  const data = brotli(b.subarray(pos.o, pos.o + compressed));
  const out: Tables = new Map();
  let at = 0;
  for (const t of dir) {
    if (at + t.length > data.length) return `table ${t.tag} lies outside the font data`;
    if (WANTED.has(t.tag) && !t.transformed) out.set(t.tag, data.subarray(at, at + t.length));
    at += t.length;
  }
  return out;
}

// --- metrics -------------------------------------------------------------------------------------

function cmapLookup(cmap: Uint8Array): ((cp: number) => number) | undefined {
  const n = u16(cmap, 2);
  let best: { off: number; fmt: number } | undefined;
  for (let i = 0; i < n; i++) {
    const p = u16(cmap, 4 + i * 8);
    const e = u16(cmap, 6 + i * 8);
    const off = u32(cmap, 8 + i * 8);
    const fmt = u16(cmap, off);
    const unicode = (p === 3 && (e === 1 || e === 10)) || p === 0;
    if (!unicode || (fmt !== 4 && fmt !== 12)) continue;
    if (!best || fmt === 12) best = { off, fmt };
  }
  if (!best) return undefined;
  const { off, fmt } = best;
  if (fmt === 12) {
    const groups = Math.min(u32(cmap, off + 12), 100_000);
    return (cp) => {
      for (let g = 0; g < groups; g++) {
        const o = off + 16 + g * 12;
        const start = u32(cmap, o);
        const end = u32(cmap, o + 4);
        if (start < 0) return 0;
        if (cp >= start && cp <= end) return u32(cmap, o + 8) + (cp - start);
      }
      return 0;
    };
  }
  const segX2 = u16(cmap, off + 6);
  if (segX2 <= 0) return undefined;
  const ends = off + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  return (cp) => {
    if (cp > 0xffff) return 0;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = u16(cmap, ends + s * 2);
      if (end < 0) return 0;
      if (cp > end) continue;
      const start = u16(cmap, starts + s * 2);
      if (cp < start) return 0;
      const delta = i16(cmap, deltas + s * 2);
      const ro = u16(cmap, ranges + s * 2);
      if (ro === 0) return (cp + delta) & 0xffff;
      const g = u16(cmap, ranges + s * 2 + ro + (cp - start) * 2);
      return g <= 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
}

function readMetrics(t: Tables): StoredFontMetrics | undefined {
  const head = t.get('head');
  const hhea = t.get('hhea');
  const hmtx = t.get('hmtx');
  const cmap = t.get('cmap');
  if (!head || !hhea || !hmtx || !cmap) return undefined;
  const upm = u16(head, 18);
  const numH = u16(hhea, 34);
  if (upm <= 0 || numH <= 0) return undefined;
  const glyph = cmapLookup(cmap);
  if (!glyph) return undefined;
  const em = (units: number): number => Math.round((units / upm) * 1000);
  const advance = (g: number): number => u16(hmtx, Math.min(g, numH - 1) * 4);
  const widths = METRIC_CODEPOINTS.map((cp) => {
    const g = glyph(cp);
    const a = g > 0 ? advance(g) : -1;
    return a < 0 ? -1 : em(a);
  });
  const lower = METRIC_CODEPOINTS.map((cp, i) => (cp >= 97 && cp <= 122 ? widths[i]! : -1)).filter((w) => w >= 0);
  const fallback = lower.length ? Math.round(lower.reduce((a, b) => a + b, 0) / lower.length) : 550;
  return { ascent: em(i16(hhea, 4)), descent: em(-i16(hhea, 6)), lineGap: em(i16(hhea, 8)), fallback, widths };
}

const STYLE_WORDS =
  /\s+(?:thin|hairline|extra\s*light|ultra\s*light|light|book|regular|normal|medium|semi\s*bold|demi\s*bold|bold|extra\s*bold|ultra\s*bold|black|heavy|italic|oblique)$/i;

/** Drops trailing weight and style words ("Poppins SemiBold Italic" -> "Poppins"); never returns empty. */
export function baseFamilyName(family: string): string {
  let out = family.trim();
  for (;;) {
    const next = out.replace(STYLE_WORDS, '');
    if (next === out || next.trim() === '') return out;
    out = next.trim();
  }
}

/** Reads family, weight, style and metrics from a font file. */
export function readFontFile(bytes: Uint8Array, decoders: FontDecoders = {}): FontFileResult {
  if (bytes.length === 0) return { ok: false, error: 'the font file is empty' };
  if (bytes.length > MAX_FONT_BYTES) return { ok: false, error: `font files are limited to ${MAX_FONT_BYTES / (1024 * 1024)} MB` };
  const mime = fontFormat(bytes);
  if (!mime) return { ok: false, error: 'not a font file: expected TrueType (.ttf), OpenType (.otf), WOFF or WOFF2' };
  let tables: Tables | string;
  try {
    tables = mime === 'font/woff2' ? woff2Tables(bytes, decoders) : mime === 'font/woff' ? woffTables(bytes, decoders) : sfntTables(bytes);
  } catch {
    return { ok: false, error: 'the font data could not be decompressed' };
  }
  if (typeof tables === 'string') return { ok: false, error: tables };
  const name = tables.get('name');
  const named = name ? familyFromNameTable(name) : undefined;
  if (!named) return { ok: false, error: 'the font has no family name' };
  // Static fonts without a typographic family name put the weight in the family ("Poppins SemiBold").
  const family = baseFamilyName(named);
  const os2 = tables.get('OS/2');
  const head = tables.get('head');
  const weightClass = os2 ? u16(os2, 4) : 400;
  const weight = Math.min(900, Math.max(100, Math.round((weightClass > 0 ? weightClass : 400) / 100) * 100));
  const italic = (os2 ? (u16(os2, 62) & 1) === 1 : false) || (head ? (u16(head, 44) & 2) === 2 : false);
  const metrics = readMetrics(tables);
  return { ok: true, value: { mime, family, weight, style: italic ? 'italic' : 'normal', ...(metrics ? { metrics } : {}) } };
}
