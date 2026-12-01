/**
 * Loads fonts into the webview with the FontFace API (no network, no CSS `@font-face` URLs, so the strict
 * CSP keeps working): the bundled web fonts once at startup, and fonts registered with the board whenever
 * the document gains one. The canvas SVG then renders those families as exports do.
 */
import type { BoardDocument } from '../core/model';
import type { FontFaceData } from '../core/text/fonts';
import { BUNDLED_FONT_FACES } from '../shared/bundled-fonts';

function bytesOf(base64: string): ArrayBuffer {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

const loaded = new Set<string>();

function add(face: FontFaceData, key: string): void {
  if (loaded.has(key) || typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return;
  loaded.add(key);
  try {
    const f = new FontFace(face.family, bytesOf(face.data), { weight: String(face.weight), style: face.style });
    document.fonts.add(f);
    // A file the browser cannot decode is reported by the panel's font check; never break the canvas.
    void f.load().catch(() => undefined);
  } catch {
    /* invalid font data: ignored, the family falls back to sans-serif */
  }
}

/** Registers the bundled web fonts (idempotent). */
export function loadBundledFonts(): void {
  for (const f of BUNDLED_FONT_FACES) add(f, `bundled:${f.family}:${f.weight}:${f.style}`);
}

/** Registers the board's own fonts that are not loaded yet (idempotent per asset). */
export function loadBoardFonts(doc: Pick<BoardDocument, 'fonts' | 'assets'> | undefined): void {
  if (!doc?.fonts) return;
  const assets = new Map(doc.assets.map((a) => [a.id, a]));
  for (const f of doc.fonts) {
    const asset = assets.get(f.assetId);
    if (!asset || !asset.mime.startsWith('font/')) continue;
    add({ family: f.family, weight: f.weight, style: f.style, mime: asset.mime, data: asset.data }, `board:${asset.hash}:${f.family}:${f.weight}:${f.style}`);
  }
}
