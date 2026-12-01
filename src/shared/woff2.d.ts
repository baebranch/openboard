/** `.woff2` imports are inlined as base64 strings (esbuild `base64` loader; a vitest plugin in tests). */
declare module '*.woff2' {
  const base64: string;
  export default base64;
}
