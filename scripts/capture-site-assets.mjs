/**
 * Retakes the product screenshots (site/assets/shot-*.png) and the frames of the use-case tour GIF.
 *
 * It builds the demo site, serves it locally, drives a headless Chrome or Edge over the DevTools protocol
 * (no extra dependencies: Node's built-in WebSocket and fetch) and, for every sample board and theme,
 * loads `demo/?sample=<id>`, hides the demo toolbar and takes a screenshot at 1440x900 and 1.5x scale
 * (2160x1350). The tour frames are the same states scaled to 1200x750 with a caption. The frames are then
 * assembled into site/assets/tour-<theme>.gif by scripts/make-gif.py (needs Python with Pillow), which
 * also losslessly shrinks the PNGs.
 *
 * Usage: node scripts/capture-site-assets.mjs [--scene mobile,flyer] [--theme light,dark] [--no-build]
 *        [--no-gif] [--out site/assets] [--port 5183] [--browser <path to chrome or msedge>]
 * The existing dashboard and flow shots are only replaced when you name those scenes.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const PORT = Number(opt('--port', '5183'));
const OUT = resolve(root, opt('--out', 'site/assets'));
const FRAMES = join(root, 'temp', 'tour-frames');
const THEMES = opt('--theme', 'light,dark').split(',');
const WIDTH = 1440;
const HEIGHT = 900;
const SCALE = 1.5;
const GIF_WIDTH = 1200;
const THEME_KEY = 'openboard.demo.theme';

/**
 * The scenes. Each is a sample board and a list of states to capture in order; the last state is the
 * product screenshot `shot-<name>-<theme>.png`, and every state is a tour frame.
 *   select: element id to click (shows the properties panel), caption: tour caption, hold: frame time (ms).
 */
const SCENES = [
  {
    name: 'dashboard',
    sample: 'dashboard',
    png: false, // the existing hand-taken dashboard shots stay unless this scene is named with --scene
    states: [{ caption: 'UI mockups with real layout, type and effects', hold: 2200 }],
  },
  {
    name: 'mobile',
    sample: 'mobile',
    states: [
      { select: 'm1-hero', caption: 'Gradients, shadows and components', hold: 1700 },
      { deselect: true, hero: true, caption: 'Mobile app screens', hold: 2300 },
    ],
  },
  {
    name: 'flyer',
    sample: 'flyer',
    states: [
      { hero: true, caption: 'Flyers and print layouts', hold: 2300 },
      { select: 'fl-card', caption: 'Frosted glass, blur and bundled fonts', hold: 1900 },
    ],
  },
  {
    name: 'flow',
    sample: 'flow',
    png: false,
    states: [{ caption: 'Flowcharts, sticky notes and whiteboards', hold: 2400 }],
  },
  {
    name: 'present',
    sample: 'deck',
    states: [{ present: 0, caption: 'Present your slides, export to PDF', hold: 2600 }],
  },
];

const only = opt('--scene', '').split(',').filter(Boolean);
const scenes = SCENES.filter((s) => only.length === 0 || only.includes(s.name));
/** Scenes whose product screenshot is written (the old dashboard and flow shots are kept by default). */
const writesPng = (scene) => scene.png !== false || only.includes(scene.name);

// --- small helpers ---------------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  const given = opt('--browser', process.env.CHROME_PATH ?? '');
  if (given) return given;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ];
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error('No Chrome or Edge found. Pass --browser <path> or set CHROME_PATH.');
  return found;
}

/** A tiny Chrome DevTools Protocol client over Node's WebSocket. */
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      const p = m.id !== undefined ? this.pending.get(m.id) : undefined;
      if (!p) return;
      this.pending.delete(m.id);
      if (m.error) p.reject(new Error(`${p.method}: ${m.error.message}`));
      else p.resolve(m.result);
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', () => rej(new Error('DevTools connection failed')), { once: true });
    });
    return new Cdp(ws);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

async function waitFor(what, test, timeout = 20000) {
  const start = Date.now();
  for (;;) {
    const v = await test();
    if (v) return v;
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${what}`);
    await sleep(150);
  }
}

// --- build and serve -------------------------------------------------------------------------------
if (!flag('--no-build')) {
  console.log('Building the site...');
  execFileSync(process.execPath, [join(root, 'scripts/build-site.mjs')], { stdio: 'inherit', cwd: root });
}
const server = spawn(process.execPath, [join(root, 'scripts/serve-site.mjs'), '--port', String(PORT)], { cwd: root, stdio: 'ignore' });
const base = `http://127.0.0.1:${PORT}/openboard/`;
await waitFor('the local site server', async () => {
  try {
    return (await fetch(base)).ok;
  } catch {
    return false;
  }
});

// --- browser ---------------------------------------------------------------------------------------
const profile = mkdtempSync(join(tmpdir(), 'openboard-shots-'));
const debugPort = 9300 + Math.floor(Math.random() * 500);
const browser = spawn(
  findBrowser(),
  [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--force-color-profile=srgb',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let cdp;
try {
  const target = await waitFor('the browser', async () => {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      return list.find((t) => t.type === 'page');
    } catch {
      return undefined;
    }
  });
  cdp = await Cdp.connect(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });

  mkdirSync(OUT, { recursive: true });
  rmSync(FRAMES, { recursive: true, force: true });
  let order = 0;

  for (const theme of THEMES) {
    mkdirSync(join(FRAMES, theme), { recursive: true });
    for (const scene of scenes) {
      await loadScene(scene, theme);
      for (let i = 0; i < scene.states.length; i++) {
        const state = scene.states[i];
        await enterState(state);
        const heroIndex = scene.states.findIndex((s) => s.hero);
        const isHero = i === (heroIndex >= 0 ? heroIndex : scene.states.length - 1);
        if (isHero && writesPng(scene)) await shot(join(OUT, `shot-${scene.name}-${theme}.png`), 1);
        // The tour frame: the same state, scaled down, with a caption.
        await caption(state.caption);
        await shot(join(FRAMES, theme, `${String(order++).padStart(2, '0')}-${scene.name}-${state.hold}.png`), GIF_WIDTH / (WIDTH * SCALE));
        await caption(undefined);
      }
      console.log(`captured ${scene.name} (${theme})`);
    }
  }
} finally {
  cdp?.close();
  browser.kill();
  server.kill();
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* the browser may still hold the profile for a moment; the OS temp cleanup removes it */
  }
}

// --- scene steps -----------------------------------------------------------------------------------
async function loadScene(scene, theme) {
  // Fresh storage and the theme first (same origin), then the sample's own page.
  await cdp.send('Page.navigate', { url: `${base}demo/` });
  await waitFor('the demo page', () => cdp.eval(`document.readyState === 'complete'`));
  await cdp.eval(`localStorage.clear(); localStorage.setItem(${JSON.stringify(THEME_KEY)}, ${JSON.stringify(theme)}); true`);
  await cdp.send('Page.navigate', { url: `${base}demo/?sample=${scene.sample}` });
  await waitFor('the demo page', () => cdp.eval(`document.readyState === 'complete'`));
  await cdp.eval(
    `(() => { const s = document.createElement('style'); s.textContent = '.demo-bar{display:none!important}'; document.head.append(s); return true; })()`,
  );
  // The board is drawn once nodes exist and their number stops changing; fonts and the fit-to-view settle after.
  let last = -1;
  let steady = 0;
  await waitFor('the board to render', async () => {
    const n = await cdp.eval(`document.querySelectorAll('.react-flow__node').length`);
    steady = n > 0 && n === last ? steady + 1 : 0;
    last = n;
    return steady >= 4;
  });
  await cdp.eval(`document.fonts.ready.then(() => true)`);
  await sleep(900);
  await park();
}

async function enterState(state) {
  if (state.deselect) {
    await press('Escape', 'Escape', 27);
    // Escape does not clear a selection in every build; a click on empty canvas does.
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: WIDTH / 2, y: 6, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: WIDTH / 2, y: 6, button: 'left', clickCount: 1 });
  }
  if (state.select) await click(state.select);
  if (state.present !== undefined) await present(state.present);
  await sleep(500);
  await tidy();
}

/** With nothing selected the properties panel only says so; hide it so the shot shows the board. */
async function tidy() {
  await cdp.eval(
    `(() => { const p = document.querySelector('.ob-properties'); if (p) p.style.display = /Select an element/.test(p.textContent || '') ? 'none' : ''; return true; })()`,
  );
  await sleep(150);
}


/** A real pointer click on an element's node (near its top-left corner, where a frame's own area is). */
async function click(id) {
  const box = await cdp.eval(
    `(() => { const n = document.querySelector('.react-flow__node[data-id="${id}"]'); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`,
  );
  if (!box) throw new Error(`No node ${id} to select`);
  const x = box.x + Math.min(14, box.w / 2);
  const y = box.y + Math.min(14, box.h / 2);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(300);
  await park();
}

/** Moves the pointer to empty canvas so no hover outline is drawn. */
async function park() {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: WIDTH / 2, y: 6 });
  await sleep(150);
}

async function press(key, code, vk) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
}

/** Opens the Slides panel, starts presenting and moves to slide `index` (0-based). */
async function present(index) {
  const clickByText = (selector, text) =>
    cdp.eval(
      `(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => (e.getAttribute('aria-label') || e.textContent || '').trim().startsWith(${JSON.stringify(text)})); if (!b) return false; b.click(); return true; })()`,
    );
  if (!(await clickByText('button', 'Slides'))) throw new Error('No Slides button');
  await waitFor('the Present button', () => clickByText('button', 'Present'));
  await waitFor('the presentation', () => cdp.eval(`!!document.querySelector('.ob-presentation img')`));
  for (let i = 0; i < index; i++) {
    await press('ArrowRight', 'ArrowRight', 39);
    await sleep(500);
  }
  await waitFor('the slide image', () => cdp.eval(`(() => { const i = document.querySelector('.ob-presentation img'); return !!i && i.complete && i.naturalWidth > 0; })()`));
  await sleep(500);
}

/** A caption pill at the bottom of the page, for tour frames. */
async function caption(text) {
  await cdp.eval(
    `(() => {
      document.getElementById('ob-tour-caption')?.remove();
      const text = ${JSON.stringify(text ?? '')};
      if (!text) return true;
      const el = document.createElement('div');
      el.id = 'ob-tour-caption';
      el.textContent = text;
      el.setAttribute('style', 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99999;padding:10px 22px;border-radius:999px;font:600 20px Inter,system-ui,sans-serif;letter-spacing:-0.1px;color:#fff;background:rgba(17,17,24,.88);box-shadow:0 8px 28px rgba(0,0,0,.35);white-space:nowrap');
      document.body.append(el);
      return true;
    })()`,
  );
  await sleep(120);
}

/** Saves a PNG of the page; `scale` below 1 gives a smaller image rendered at that size, not resampled. */
async function shot(file, scale) {
  const r = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale },
    captureBeyondViewport: false,
  });
  await writeFile(file, Buffer.from(r.data, 'base64'));
}

// --- GIFs and PNG shrinking --------------------------------------------------------------------------
if (!flag('--no-gif')) {
  const python = ['python', 'python3', 'py'].find((p) => {
    try {
      execFileSync(p, ['-c', 'import PIL'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  });
  if (!python) {
    console.warn('Python with Pillow was not found: the tour GIFs were not built and the PNGs were not shrunk. The frames are in temp/tour-frames.');
  } else {
    for (const theme of THEMES) {
      execFileSync(python, [join(root, 'scripts/make-gif.py'), join(FRAMES, theme), join(OUT, `tour-${theme}.gif`)], { stdio: 'inherit' });
    }
    const shots = scenes.filter(writesPng).flatMap((s) => THEMES.map((t) => join(OUT, `shot-${s.name}-${t}.png`)));
    execFileSync(python, [join(root, 'scripts/make-gif.py'), '--optimize', ...shots], { stdio: 'inherit' });
  }
}
console.log(`Done. Screenshots are in ${OUT}`);
