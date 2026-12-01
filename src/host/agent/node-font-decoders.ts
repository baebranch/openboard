/** WOFF (zlib) and WOFF2 (Brotli) decompression for font registration in Node hosts, with an output size cap. */
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import type { FontDecoders } from '../../core/text/font-file';

const MAX_FONT_DECODED_BYTES = 64 * 1024 * 1024;

export const nodeFontDecoders: FontDecoders = {
  inflate: (b) => new Uint8Array(inflateSync(b, { maxOutputLength: MAX_FONT_DECODED_BYTES })),
  brotli: (b) => new Uint8Array(brotliDecompressSync(b, { maxOutputLength: MAX_FONT_DECODED_BYTES })),
};
