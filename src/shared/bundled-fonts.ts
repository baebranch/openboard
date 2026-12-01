/**
 * The bundled web fonts (Inter, Roboto, Open Sans, Poppins; Latin subset; weights 400, 500, 600, 700) as
 * base64 WOFF2. esbuild inlines the files from the exact-pinned `@fontsource/*` devDependencies into the
 * host and webview bundles (`.woff2` base64 loader), so nothing is fetched at runtime.
 *
 * The webview registers them with the FontFace API for the canvas; exports embed the faces they use
 * (`renderToSvg({ fontFaces })`). The core never imports this module, so code mode stays small.
 * The fonts are licensed under the SIL Open Font License 1.1 (see THIRD_PARTY_NOTICES.md).
 */
import type { FontFaceData } from '../core/text/fonts';
import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff2';
import inter500 from '@fontsource/inter/files/inter-latin-500-normal.woff2';
import inter600 from '@fontsource/inter/files/inter-latin-600-normal.woff2';
import inter700 from '@fontsource/inter/files/inter-latin-700-normal.woff2';
import roboto400 from '@fontsource/roboto/files/roboto-latin-400-normal.woff2';
import roboto500 from '@fontsource/roboto/files/roboto-latin-500-normal.woff2';
import roboto600 from '@fontsource/roboto/files/roboto-latin-600-normal.woff2';
import roboto700 from '@fontsource/roboto/files/roboto-latin-700-normal.woff2';
import openSans400 from '@fontsource/open-sans/files/open-sans-latin-400-normal.woff2';
import openSans500 from '@fontsource/open-sans/files/open-sans-latin-500-normal.woff2';
import openSans600 from '@fontsource/open-sans/files/open-sans-latin-600-normal.woff2';
import openSans700 from '@fontsource/open-sans/files/open-sans-latin-700-normal.woff2';
import poppins400 from '@fontsource/poppins/files/poppins-latin-400-normal.woff2';
import poppins500 from '@fontsource/poppins/files/poppins-latin-500-normal.woff2';
import poppins600 from '@fontsource/poppins/files/poppins-latin-600-normal.woff2';
import poppins700 from '@fontsource/poppins/files/poppins-latin-700-normal.woff2';

const face = (family: string, weight: number, data: string): FontFaceData => ({ family, weight, style: 'normal', mime: 'font/woff2', data });

export const BUNDLED_FONT_FACES: readonly FontFaceData[] = [
  face('Inter', 400, inter400),
  face('Inter', 500, inter500),
  face('Inter', 600, inter600),
  face('Inter', 700, inter700),
  face('Roboto', 400, roboto400),
  face('Roboto', 500, roboto500),
  face('Roboto', 600, roboto600),
  face('Roboto', 700, roboto700),
  face('Open Sans', 400, openSans400),
  face('Open Sans', 500, openSans500),
  face('Open Sans', 600, openSans600),
  face('Open Sans', 700, openSans700),
  face('Poppins', 400, poppins400),
  face('Poppins', 500, poppins500),
  face('Poppins', 600, poppins600),
  face('Poppins', 700, poppins700),
];
