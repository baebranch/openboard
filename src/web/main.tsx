/**
 * Web demo entry point (bundled to site/demo/app.js by scripts/build-site.mjs). The editor UI is the
 * same `App` the VS Code webview renders; instead of `acquireVsCodeApi()` its messages go to an
 * in-page `WebHost`, which runs the board and the agent tool registry right here in the tab.
 */
import { createRoot } from 'react-dom/client';
import { validateBoard, validateHostToWebview, validateWebviewToHost } from 'openboard-validators';
import { unzlibSync } from 'fflate';
import { setQuickJsWasmLoader } from '../codemode/sandbox';
import type { SkillFile } from '../codemode/surface';
import { App } from '../webview/App';
import { emitHostViewport, emitViewCommand } from '../webview/canvas/viewportBus';
import { createRenderRequestHandler } from '../webview/export/host';
import { rasterize } from '../webview/export/rasterizer';
import { receiveFonts, setFontRequestSender } from '../webview/fonts';
import { loadBoardFonts, loadBundledFonts } from '../webview/font-faces';
import { initL10n } from '../webview/i18n/t';
import { createMessaging } from '../webview/messaging';
import { setOpSender } from '../webview/ops';
import { store } from '../webview/store';
import { getThemeAdapter } from '../webview/theme';
import '../webview/app.css';
import { mountDemoBar } from './demo-bar';
import { WebHost } from './host';
import { fetchSiteAsset } from './site-asset';
import { DEFAULT_SAMPLE, SAMPLES, findSample } from './samples';
import { findModelContext, registerWebMcpTools } from './webmcp';

const STORAGE_KEY = 'openboard.demo.board';
const THEME_KEY = 'openboard.demo.theme';

// --- theme: the editor reads VS Code's body classes; the demo sets them itself --------------------
type DemoTheme = 'light' | 'dark';
const storedTheme = localStorage.getItem(THEME_KEY);
let theme: DemoTheme = storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
const applyTheme = (): void => {
  document.body.classList.toggle('vscode-light', theme === 'light');
  document.body.classList.toggle('vscode-dark', theme === 'dark');
};
applyTheme();

initL10n();
getThemeAdapter();

// --- browser services ------------------------------------------------------------------------------
function download(fileName: string, bytes: Uint8Array, mime: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;
function persist(text: string): void {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, text);
    } catch {
      /* storage full or disabled: the board still works, it is just not kept */
    }
  }, 400);
}

// Code mode fetches QuickJS on the first script, not at page load.
setQuickJsWasmLoader(async () => (await fetchSiteAsset('quickjs.wasm')).arrayBuffer());

// --- host <-> editor UI ----------------------------------------------------------------------------
// Messages are delivered asynchronously, like real webview messages, so neither side re-enters the other.
let host!: WebHost;
const api = { postMessage: (m: unknown) => queueMicrotask(() => host.receive(m)) };
const messaging = createMessaging(
  api,
  { validateHostToWebview, validateWebviewToHost },
  store,
  {
    onViewport: emitHostViewport,
    onViewCommand: emitViewCommand,
    onRenderRequest: createRenderRequestHandler((m) => api.postMessage(m), store),
    onFonts: receiveFonts,
  },
  (message) => console.warn(message),
);

const saved = localStorage.getItem(STORAGE_KEY) ?? undefined;
host = new WebHost(
  {
    validateBoard,
    messageValidators: { validateHostToWebview, validateWebviewToHost },
    rasterize: async (svg, options) => new Uint8Array(await (await rasterize({ svg, ...options, reply: 'render' })).arrayBuffer()),
    download,
    persist,
    // WOFF fonts use zlib; WOFF2 (Brotli) is not supported in the web demo.
    fontDecoders: { inflate: (b) => unzlibSync(b) },
    log: (m) => console.warn(m),
  },
  (m) => queueMicrotask(() => messaging.receive(m)),
  saved,
);

setOpSender((m) => messaging.send(m));
setFontRequestSender(() => messaging.send({ type: 'fonts:request' }));
loadBundledFonts();
store.subscribe(() => loadBoardFonts(store.getState().doc));

const container = document.getElementById('root');
if (container) createRoot(container).render(<App />);

// --- keyboard: undo/redo/save live in the IDE in VS Code; the demo handles them -------------------
const isTextTarget = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 's') {
    e.preventDefault();
    host.save();
    return;
  }
  if (isTextTarget(e.target)) return;
  if (k === 'z' && !e.shiftKey) {
    e.preventDefault();
    host.undo();
  } else if ((k === 'z' && e.shiftKey) || k === 'y') {
    e.preventDefault();
    host.redo();
  }
});

// --- demo toolbar, sample board, WebMCP ------------------------------------------------------------
/** Fits the whole board in view once the canvas has drawn the new content. */
function fitAfterRender(): void {
  setTimeout(() => requestAnimationFrame(() => emitViewCommand('zoomToFit')), 50);
}

const modelContext = findModelContext();
const bar = mountDemoBar({
  host,
  theme: () => theme,
  toggleTheme: () => {
    theme = theme === 'light' ? 'dark' : 'light';
    localStorage.setItem(THEME_KEY, theme);
    applyTheme();
  },
  samples: SAMPLES,
  loadSample: (id) => {
    const sample = findSample(id);
    if (!sample) return;
    host.newBoard();
    void host
      .seed(sample.build)
      .then(fitAfterRender)
      .catch((e: unknown) => store.addNotice('warn', `The sample board could not be built: ${String(e)}`));
  },
  webMcp: modelContext !== undefined,
});

messaging.ready();
if (saved === undefined) {
  // `?sample=<id>` opens a first-time visit on that sample (a link to a use case); the default is the dashboard.
  const first = findSample(new URLSearchParams(location.search).get('sample')) ?? findSample(DEFAULT_SAMPLE)!;
  void host
    .seed(first.build)
    .then(fitAfterRender)
    .catch((e: unknown) => console.warn('sample board:', e));
}

if (modelContext) {
  void fetchSiteAsset('skill.json')
    .then((r) => r.json() as Promise<SkillFile>)
    .then((skill) =>
      registerWebMcpTools(modelContext, host.registry, {
        skill: () => skill,
        confirm: async (title, message) => window.confirm(`${title}\n\n${message}`),
        log: (m) => console.warn(m),
      }),
    )
    .then((names) => bar.setWebMcp(names.length > 0 ? `WebMCP: ${names.length} tools` : undefined))
    .catch((e: unknown) => {
      console.warn('WebMCP registration failed:', e);
      bar.setWebMcp(undefined);
    });
}
