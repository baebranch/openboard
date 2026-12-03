/**
 * The demo's own toolbar (plain DOM, outside the editor UI): a link back to the site, New, Open, Save,
 * the samples menu, Undo, Redo, theme and the WebMCP status. In VS Code these are IDE features.
 */
import type { WebHost } from './host';

export interface DemoBarOptions {
  host: WebHost;
  theme(): 'light' | 'dark';
  toggleTheme(): void;
  /** The samples offered in the toolbar. */
  samples: ReadonlyArray<{ id: string; label: string }>;
  loadSample(id: string): void;
  /** True when the browser exposes WebMCP (`document.modelContext`). */
  webMcp: boolean;
}

export interface DemoBar {
  /** Shows the WebMCP status text, or the "not available" hint when undefined. */
  setWebMcp(text: string | undefined): void;
}

const NO_WEBMCP_HINT =
  'This browser does not expose WebMCP (document.modelContext), so agents cannot call the board tools here. See the site for how to enable it.';

function button(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

export function mountDemoBar(o: DemoBarOptions): DemoBar {
  const bar = document.createElement('nav');
  bar.className = 'demo-bar';
  bar.setAttribute('aria-label', 'Demo');

  const home = document.createElement('a');
  home.className = 'demo-brand';
  home.href = '../';
  home.textContent = 'OpenBoard';
  home.title = 'Back to the OpenBoard site';

  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.openboard,application/json';
  file.hidden = true;
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    void f.text().then((text) => {
      const problem = o.host.open(text);
      if (problem) window.alert(problem);
    });
  });

  const confirmDiscard = (): boolean => !o.host.isDirty || window.confirm('Replace the current board? Unsaved changes are lost (download it first with Save).');

  // A menu of ready-made boards, one per use case; choosing one replaces the current board.
  const samples = document.createElement('select');
  samples.className = 'demo-samples';
  samples.title = 'Load a sample board';
  samples.setAttribute('aria-label', 'Load a sample board');
  const prompt = document.createElement('option');
  prompt.value = '';
  prompt.textContent = 'Samples';
  samples.append(prompt, ...o.samples.map((s) => Object.assign(document.createElement('option'), { value: s.id, textContent: s.label })));
  samples.addEventListener('change', () => {
    const id = samples.value;
    samples.value = '';
    if (id !== '' && confirmDiscard()) o.loadSample(id);
  });

  const undo = button('Undo', 'Undo (Ctrl+Z)', () => o.host.undo());
  const redo = button('Redo', 'Redo (Ctrl+Shift+Z)', () => o.host.redo());
  const save = button('Save', 'Download the board as a .openboard file (Ctrl+S)', () => o.host.save());
  const theme = button('', 'Switch between light and dark mode', () => {
    o.toggleTheme();
    sync();
  });

  const status = document.createElement('span');
  status.className = 'demo-webmcp';
  status.setAttribute('role', 'status');

  bar.append(
    home,
    button('New', 'Start an empty board', () => {
      if (confirmDiscard()) o.host.newBoard();
    }),
    button('Open…', 'Open a .openboard file from your computer', () => {
      if (confirmDiscard()) file.click();
    }),
    save,
    samples,
    undo,
    redo,
    theme,
    status,
    file,
  );
  document.body.appendChild(bar);

  function sync(): void {
    undo.disabled = !o.host.canUndo;
    redo.disabled = !o.host.canRedo;
    save.textContent = o.host.isDirty ? 'Save •' : 'Save';
    theme.textContent = o.theme() === 'light' ? 'Dark' : 'Light';
  }
  o.host.onDidChange(sync);
  sync();

  const setWebMcp = (text: string | undefined): void => {
    status.dataset.state = text ? 'on' : 'off';
    status.textContent = text ?? 'WebMCP: unavailable';
    status.title = text ? 'AI agents in this browser can use the openboard_* tools on this board.' : NO_WEBMCP_HINT;
  };
  setWebMcp(o.webMcp ? 'WebMCP: starting…' : undefined);
  return { setWebMcp };
}
