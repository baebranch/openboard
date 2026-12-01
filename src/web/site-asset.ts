/**
 * The only network access in src/: the web demo loading its own static files (quickjs.wasm,
 * skill.json) from the page's origin. Anything that would resolve to another origin is refused,
 * matching the demo page's `connect-src 'self'` CSP. test/no-sockets.test.ts exempts this file alone.
 */
export async function fetchSiteAsset(name: string): Promise<Response> {
  const url = new URL(name, document.baseURI);
  if (url.origin !== location.origin) throw new Error(`refusing cross-origin asset: ${url.href}`);
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res;
}
