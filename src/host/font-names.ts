/**
 * Reads font family names from TrueType / OpenType files and collections (.ttf, .otf, .ttc, .otc)
 * through a random-access reader, so only the header, the table directory and the `name` table are
 * read, never whole font files. Pure: no fs, vscode, or process access.
 */

/** Reads `length` bytes at `offset`; may return fewer at the end of the file. */
export type ByteReader = (offset: number, length: number) => Promise<Uint8Array>;

const TAG_TTCF = 0x74746366; // 'ttcf'
const TAG_NAME = 0x6e616d65; // 'name'
const SFNT_VERSIONS = new Set([0x00010000, 0x4f54544f /* OTTO */, 0x74727565 /* true */, 0x74797031 /* typ1 */]);

import { familyFromNameTable } from '../core/text/font-file';

export { familyFromNameTable };

/** Upper bounds that keep a malformed or hostile file from causing large reads. */
const MAX_FONTS_IN_COLLECTION = 64;
const MAX_TABLES = 512;
const MAX_NAME_TABLE_BYTES = 512 * 1024;

const u16 = (b: Uint8Array, o: number): number => (o + 2 <= b.length ? (b[o]! << 8) | b[o + 1]! : -1);
const u32 = (b: Uint8Array, o: number): number => (o + 4 <= b.length ? ((b[o]! << 24) >>> 0) + (b[o + 1]! << 16) + (b[o + 2]! << 8) + b[o + 3]! : -1);

/** Family name of the single font whose table directory starts at `base`. */
async function familyAt(read: ByteReader, base: number): Promise<string | undefined> {
  const head = await read(base, 12);
  if (!SFNT_VERSIONS.has(u32(head, 0))) return undefined;
  const numTables = u16(head, 4);
  if (numTables <= 0 || numTables > MAX_TABLES) return undefined;
  const dir = await read(base + 12, numTables * 16);
  for (let i = 0; i < numTables; i++) {
    const r = i * 16;
    if (u32(dir, r) !== TAG_NAME) continue;
    const offset = u32(dir, r + 8);
    const length = u32(dir, r + 12);
    if (offset < 0 || length <= 0) return undefined;
    return familyFromNameTable(await read(offset, Math.min(length, MAX_NAME_TABLE_BYTES)));
  }
  return undefined;
}

/** Every family name in a font file or collection (deduplicated, in file order). Never throws. */
export async function readFontFamilies(read: ByteReader): Promise<string[]> {
  try {
    const head = await read(0, 12);
    const bases: number[] = [];
    if (u32(head, 0) === TAG_TTCF) {
      const n = Math.min(u32(head, 8), MAX_FONTS_IN_COLLECTION);
      if (n <= 0) return [];
      const offsets = await read(12, n * 4);
      for (let i = 0; i < n; i++) {
        const o = u32(offsets, i * 4);
        if (o >= 0) bases.push(o);
      }
    } else {
      bases.push(0);
    }
    const out: string[] = [];
    for (const b of bases) {
      const name = await familyAt(read, b);
      if (name !== undefined && !out.includes(name)) out.push(name);
    }
    return out;
  } catch {
    return [];
  }
}

/** Reader over an in-memory buffer (tests, small files). */
export function bufferReader(buf: Uint8Array): ByteReader {
  return async (offset, length) => buf.subarray(Math.max(0, offset), Math.max(0, offset) + Math.max(0, length));
}
