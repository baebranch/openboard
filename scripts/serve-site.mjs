/**
 * Minimal static server for the built site (dist-site/), mounted at /openboard/ like GitHub Pages
 * serves https://baebranch.github.io/openboard/. Local only: it listens on 127.0.0.1.
 * Usage: node scripts/serve-site.mjs [--port 5173] [--dir dist-site]
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const port = Number(arg('--port', '5173'));
const dir = resolve(root, arg('--dir', 'dist-site'));
const BASE = '/openboard/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/' || url.pathname === '/openboard') {
    res.writeHead(302, { Location: BASE });
    res.end();
    return;
  }
  if (!url.pathname.startsWith(BASE)) {
    res.writeHead(404).end('Not found');
    return;
  }
  const rel = decodeURIComponent(url.pathname.slice(BASE.length));
  let file = normalize(join(dir, rel));
  if (file !== dir && !file.startsWith(dir + sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    // Like GitHub Pages: /demo redirects to /demo/ so relative URLs resolve inside it.
    if (!url.pathname.endsWith('/')) {
      res.writeHead(301, { Location: `${url.pathname}/` });
      res.end();
      return;
    }
    file = join(file, 'index.html');
  }
  if (!existsSync(file)) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    // Most likely a previous run of this server: reuse it (the launch configuration still opens the page).
    console.log(`Port ${port} is in use; assuming an earlier server is still running.`);
    console.log(`OpenBoard site: http://localhost:${port}${BASE}`);
    return;
  }
  throw err;
});

server.listen(port, '127.0.0.1', () => {
  // The launch configuration waits for this line.
  console.log(`OpenBoard site: http://localhost:${port}${BASE}`);
});
