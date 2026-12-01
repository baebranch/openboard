/**
 * Web host: the in-page counterpart of the VS Code extension host. It owns one board
 * (`BoardDocumentState`), fans its changes out to the editor UI through `SessionHub` / `routeMessage`
 * (the same code the extension uses), and runs every edit through the shared tool registry.
 *
 * Browser services are injected (`WebHostServices`) so the host runs under Node in tests: rasterizing,
 * downloading files, persisting the board, and reporting notices. No vscode or Node imports.
 */
import { createEmptyDocument, parse, type BoardValidator } from '../core/format/parser';
import { serialize } from '../core/format/serializer';
import { resolveSettings, type Settings } from '../core/settings/settings';
import type { FontDecoders } from '../core/text/font-file';
import type { BoardInfo, BoardLifecycleHost } from '../core/tools/board-tools';
import type { ExportHost, RasterizeOptions } from '../core/tools/export-tools';
import type { DefaultToolRegistry } from '../core/tools/registry';
import { normalizeBoardPath, type BoardHost } from '../core/tools/resolution';
import { MemorySelectionStore } from '../core/tools/view-tools';
import type { BoardModel } from '../core/ops/model';
import { createRegistry } from '../host/agent/registry-setup';
import { loadFromBytes, type LoadOutcome } from '../host/editor/loader';
import { BoardDocumentState } from '../host/editor/state';
import { routeMessage, SessionHub, type Session } from '../host/editor/session';
import { createMessageValidation, type HostToWebview, type MessageValidators, type WebviewToHost } from '../shared/messages';
import { BUNDLED_FONT_FACES } from '../shared/bundled-fonts';

/** The one board of the demo. Tools accept it by this path (or no `board` at all). */
export const WEB_BOARD_PATH = '/demo.openboard';

export interface WebHostServices {
  /** Board file JSON validator (dist/validators.js `validateBoard`). */
  validateBoard: BoardValidator;
  messageValidators: MessageValidators;
  /** SVG to encoded image bytes (the editor's own canvas rasterizer in the browser). */
  rasterize(svg: string, options: RasterizeOptions): Promise<Uint8Array>;
  /** Offers bytes to the user as a downloaded file. */
  download(fileName: string, bytes: Uint8Array, mime: string): void;
  /** Stores the board text (autosave), or undefined to skip persistence. */
  persist?(text: string): void;
  /** Font decompression (WOFF via zlib); WOFF2 is not supported on the web. */
  fontDecoders?: FontDecoders;
  log?(message: string): void;
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  openboard: 'application/json',
};

const fileNameOf = (path: string): string => path.replace(/\\/g, '/').split('/').pop() || 'export';
const mimeOf = (path: string): string => MIME_BY_EXT[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

const failure = (code: string, message: string): Error => Object.assign(new Error(message), { code });

export class WebHost {
  readonly registry: DefaultToolRegistry;
  readonly selection = new MemorySelectionStore();
  private state: BoardDocumentState;
  private hub: SessionHub;
  private session: Session;
  private detach: () => void = () => undefined;
  private offEdit: () => void = () => undefined;
  private dirty = false;
  private connected = false;
  private readonly listeners = new Set<() => void>();
  private readonly settings: Settings = resolveSettings(() => undefined, { ideFontFamily: '' });
  private readonly validation: ReturnType<typeof createMessageValidation>;

  /** `post` delivers host messages to the editor UI (its `messaging.receive`). */
  constructor(
    private readonly services: WebHostServices,
    post: (message: HostToWebview) => void,
    initialText?: string,
  ) {
    const log = services.log ?? (() => undefined);
    this.validation = createMessageValidation(services.messageValidators, { warn: log });
    // Until the editor UI reports `ready`, its `init` will carry the whole document: drop earlier patches.
    this.session = { id: 'web', post: (m) => (this.connected || m.type === 'init' ? post(m) : undefined) };
    this.state = this.load(initialText);
    this.hub = this.attach(this.state);
    this.registry = createRegistry({
      boardHost: this.boardHost(),
      exportHost: this.exportHost(),
      lifecycleHost: this.lifecycleHost(),
      selection: this.selection,
      ...(services.fontDecoders ? { fontDecoders: services.fontDecoders } : {}),
    });
  }

  // --- public API ----------------------------------------------------------------------------------

  /** The open board's model (undefined only for an unreadable file). */
  get model(): BoardModel | undefined {
    return this.state.model;
  }

  get isDirty(): boolean {
    return this.dirty;
  }

  get canUndo(): boolean {
    return this.state.history?.canUndo() ?? false;
  }

  get canRedo(): boolean {
    return this.state.history?.canRedo() ?? false;
  }

  /** Notified on every document change, save and board switch (for toolbar state). */
  onDidChange(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** A raw message from the editor UI. */
  receive(raw: unknown): void {
    if ((raw as { type?: unknown } | null)?.type === 'ready') this.connected = true;
    routeMessage(
      {
        state: this.state,
        accept: (direction, data) => this.validation.accept(direction, data),
        getSettings: () => this.settings,
        logger: { warn: this.services.log ?? (() => undefined) },
        hub: this.hub,
        handlers: {
          op: (session, msg) => this.runOp(session, msg),
          selection: (_s, ids) => this.selection.set(WEB_BOARD_PATH, ids),
        },
        listFonts: async () => [],
      },
      this.session,
      raw,
    );
  }

  undo(): boolean {
    const { model, history } = this.state;
    const done = !!model && !!history && history.undo(model);
    if (done) this.changed(true);
    return done;
  }

  redo(): boolean {
    const { model, history } = this.state;
    const done = !!model && !!history && history.redo(model);
    if (done) this.changed(true);
    return done;
  }

  /** Board file text (what Save downloads and autosave stores). */
  text(): string {
    return new TextDecoder().decode(this.state.toBytes());
  }

  /** Replaces the board (Open, New, sample). Returns a message when the text is not a usable board. */
  open(text: string): string | undefined {
    const next = this.load(text);
    if (!next.isValid) return 'This file is not a valid OpenBoard board.';
    this.detach();
    this.hub.dispose();
    this.state.dispose();
    this.state = next;
    this.hub = this.attach(next);
    this.dirty = false;
    // The editor UI starts over from the new document.
    this.receive({ type: 'ready' });
    this.persist();
    this.notify();
    return undefined;
  }

  newBoard(): void {
    this.open(serialize(createEmptyDocument()));
  }

  /**
   * Fills the board through the tool registry (the sample board), then starts a clean history so
   * the first Undo does not take the sample apart. Tool errors reject.
   */
  async seed(build: (invoke: (tool: string, input: Record<string, unknown>) => Promise<unknown>) => Promise<void>): Promise<void> {
    await build(async (tool, input) => {
      const result = await this.registry.invoke(tool, { board: WEB_BOARD_PATH, ...input });
      const err = (result as { error?: { code?: string; message?: string } } | null)?.error;
      if (err) throw failure(err.code ?? 'error', `${tool}: ${err.message ?? 'failed'}`);
      return result;
    });
    this.state.history?.clear();
    this.dirty = false;
    this.persist();
    this.notify();
  }

  /** Downloads the board file and marks it saved. */
  save(): void {
    this.services.download('board.openboard', this.state.toBytes(), 'application/json');
    this.persist();
    this.dirty = false;
    this.notify();
  }

  // --- internals -----------------------------------------------------------------------------------

  private load(text: string | undefined): BoardDocumentState {
    const outcome: LoadOutcome =
      text === undefined
        ? { ok: true, doc: createEmptyDocument(), readOnly: false }
        : loadFromBytes(new TextEncoder().encode(text), (t) => parse(t, { validator: this.services.validateBoard }));
    return new BoardDocumentState(WEB_BOARD_PATH, outcome);
  }

  private attach(state: BoardDocumentState): SessionHub {
    const hub = new SessionHub(state);
    this.detach = hub.attach(this.session);
    this.offEdit();
    this.offEdit = state.onDidEdit(() => this.changed(true));
    return hub;
  }

  private changed(dirty: boolean): void {
    if (dirty) this.dirty = true;
    this.persist();
    this.notify();
  }

  private persist(): void {
    if (!this.services.persist || !this.state.model) return;
    try {
      this.services.persist(this.text());
    } catch (e) {
      this.services.log?.(`Autosave failed: ${String(e)}`);
    }
  }

  private notify(): void {
    for (const l of [...this.listeners]) l();
  }

  private runOp(session: Session, msg: Extract<WebviewToHost, { type: 'op' }>): void {
    if (!this.state.model) return;
    const extra = typeof msg.input === 'object' && msg.input !== null ? (msg.input as Record<string, unknown>) : {};
    let input: Record<string, unknown> = { ...extra, board: WEB_BOARD_PATH };
    // Exports started in the editor (Export dialog, slides PDF) have no destination: download them.
    if (msg.tool === 'openboard.export' && extra['path'] === undefined) {
      const format = typeof extra['format'] === 'string' ? extra['format'] : 'png';
      input = { ...input, path: `board.${format === 'jpeg' ? 'jpg' : format}` };
    }
    void this.hub
      .runGestureAsync(session, msg.gestureId, () => this.registry.invoke(msg.tool, input))
      .then((result) => {
        const err = (result as { error?: { code?: string; message?: string } } | null)?.error;
        if (err) session.post({ type: 'notice', level: 'warn', message: err.message ?? err.code ?? 'Operation failed' });
      })
      .catch((e: unknown) => this.services.log?.(`op ${msg.tool} failed: ${String(e)}`));
  }

  private isBoard(path: string): boolean {
    return normalizeBoardPath(path) === WEB_BOARD_PATH;
  }

  private boardHost(): BoardHost {
    return {
      isOpen: (path) => (this.isBoard(path) ? this.state.model : undefined),
      exists: (path) => this.isBoard(path),
      openInBackground: (path) => {
        if (!this.isBoard(path) || !this.state.model) throw failure('not_found', `Board not found: ${path}`);
        return this.state.model;
      },
      activeBoard: () => this.state.model,
      openBoards: () => [WEB_BOARD_PATH],
      // Everything stays in this browser tab, so there is no workspace to protect.
      isWorkspaceTrusted: () => true,
    };
  }

  private lifecycleHost(): BoardLifecycleHost {
    const info = (): BoardInfo => ({ path: WEB_BOARD_PATH, dirty: this.dirty });
    const onlyOne = (what: string): Promise<never> =>
      Promise.reject(failure('not_supported', `The web demo has one board (${WEB_BOARD_PATH}); ${what} is not available.`));
    return {
      list: () => [info()],
      active: () => WEB_BOARD_PATH,
      open: (path) => (this.isBoard(path) ? Promise.resolve(info()) : Promise.reject(failure('not_found', `Board not found: ${path}`))),
      create: () => onlyOne('creating another board'),
      save: async (path) => {
        if (!this.isBoard(path)) throw failure('not_found', `Board not found: ${path}`);
        this.save();
      },
      close: () => onlyOne('closing it'),
    };
  }

  private exportHost(): ExportHost {
    return {
      rasterize: (svg, options) => this.services.rasterize(svg, options),
      // A path from an agent or the editor names the downloaded file; nothing is written elsewhere.
      writeFile: async (path, bytes) => this.services.download(fileNameOf(path), bytes, mimeOf(path)),
      fontFaces: () => BUNDLED_FONT_FACES,
    };
  }
}
