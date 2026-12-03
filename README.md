# OpenBoard: whiteboards, flowcharts and UI mockups in your editor

OpenBoard is an infinite canvas inside VS Code and compatible editors (VSCodium, Cursor, Kiro and others) for sketching ideas, drawing diagrams and flowcharts, and designing polished app and web screens, all on the same board. Every board is a plain `.openboard` JSON file that diffs, merges and lives in source control next to your code. Build boards yourself or let your AI agent build them. Free and open source (MIT). [Try the live demo](https://baebranch.github.io/openboard/demo/).

![A tour of OpenBoard: a dashboard mockup, mobile app screens, an event flyer, a flowchart with sticky notes and a slide in presentation mode](site/assets/tour-light.gif)

## What you can make

- **UI mockups and app screens.** Shadows, gradients, background blur, real typography with bundled fonts, icons, device frames, ready-made UI components and auto layout, so a mockup looks like the finished screen.
- **Design systems.** Color and number tokens with light and dark values, named text, effect and color styles, and reusable components with instances and per-instance overrides.
- **Flowcharts and diagrams.** Flow shapes, connectors that follow their ends, automatic layout, and Mermaid flowchart import.
- **Whiteboards and brainstorms.** Sticky notes, freehand ink, shapes, text and images on an infinite canvas with snapping, grid and minimap.
- **Slides and handoff.** Every top-level frame is a slide: present them full screen, or export to PNG, SVG, JPEG, WebP or a multi-page PDF.
- **Designs drafted by AI agents.** Agents get tokenized UI components, previews that report what changed, and design lint checks, so first drafts come out clean.

![Three phone screens of a fitness app side by side: Home with a gradient daily goal card, Activity with a bar chart, and Profile with settings toggles](site/assets/shot-mobile-light.png)

![An A4 event flyer with a gradient background, blurred glows, gradient headline type and a frosted glass details card, next to a brief, a color palette and a type specimen](site/assets/shot-flyer-light.png)

![A dashboard mockup with a navbar, stat cards and a table on the canvas, the tool palette, the properties panel showing auto layout settings, and the minimap](site/assets/shot-dashboard-light.png)

![A sign-up flowchart imported from Mermaid with three coloured sticky notes below it, one of them selected with its properties shown](site/assets/shot-flow-light.png)

![Presentation mode showing the title slide of a product review deck full screen, with slide controls at the bottom](site/assets/shot-present-light.png)

## Features

- **Canvas and drawing.** Rectangles, ellipses, diamonds, lines, arrows with connectors, freehand ink, rich text, images, frames, sticky notes and 167 icons. Undo and redo, grouping, alignment, z-order, snapping, grid, minimap and zoom controls, plus layers, slides and components panels.
- **Visual design.** Drop and inner shadows, linear, radial and angular gradients, layer and background blur, blend modes, per-corner radius, inside, center or outside strokes, per-side borders, and image fills.
- **Typography.** Inter, Roboto, Open Sans and Poppins are bundled and embedded in exports, your own TTF, OTF or WOFF files can be added to a board, and text supports letter spacing, line height, case, max lines, mixed runs and gradient text.
- **Auto layout.** Row, column, wrapping and grid layouts with gap, padding, alignment, `fixed`, `hug` and `fill` sizing, min and max sizes and constraints. Frames reflow when you resize them.
- **Components and tokens.** Masters and instances with overrides, a built-in UI kit, device frames for phones, tablets, browsers and desktop, color and font tokens, number tokens bound to radius, stroke and opacity, and named styles.
- **Diagrams.** Automatic layout for flow diagrams, Mermaid flowchart import, and a reusable library for saving and placing your own components.
- **Export and present.** PNG, SVG, JPEG, WebP and PDF come from the same renderer as the canvas (PNG can embed the board so it can be re-imported). Presentation mode steps through your slides.
- **Built for AI agents.** Five small tools give any agent the full editor, over VS Code language model tools, a local MCP server, and WebMCP in the browser. See [Agent tools](#agent-tools).
- **Private by design.** Fully offline: no telemetry or remote content, and fonts and icons ship with the extension. The optional MCP channel is local only (named pipe or Unix socket, never a TCP port).

Details for the design features are in [Mockup design](#mockup-design).

## Live demo

Try OpenBoard in your browser at **[baebranch.github.io/openboard](https://baebranch.github.io/openboard/)**. The **Samples** menu in the demo toolbar loads a dashboard, a mobile app, a flyer, a flowchart with notes and a slide deck, each built through the same tools an agent uses. The demo is the same editor and agent tool registry running entirely in the page: boards autosave to the browser's local storage, **Save** downloads a `.openboard` file, and nothing is sent anywhere. In a browser with [WebMCP](https://developer.chrome.com/docs/ai/webmcp) (`document.modelContext`), the five agent tools are registered with the page, so the browser's AI agent can build boards there; scripts and destructive actions ask first. Font upload in the demo accepts TTF, OTF and WOFF (not WOFF2).

## Usage

- Create a board with **OpenBoard: New Board** (or right-click a folder in the Explorer), or just create a file ending in `.openboard`.
- Opening a `.openboard` file shows the whiteboard. **OpenBoard: Open as Text** shows the raw JSON.
- Commands: New Board, Export Board, Zoom to Fit, Toggle Grid, Toggle Minimap, Open as Text, Copy MCP Server Config.
- Hovering an element shows a thin blue box; selecting it shows the thicker box with resize corners. To draw a connector, hold Alt (Option on macOS) to show the connection points on the element sides and drag from one, or pin them on with **Show connection points** in the tool palette.

## Mockup design

Boards can describe app and web screens as well as whiteboards. Everything below is optional: a board that uses none of it loads, edits and exports exactly as before.

- **Styling.** Per-corner radius, text weight and text color, text wrapping inside the box, image fills (`cover`, `contain`, `stretch`) and frame clipping.
- **Design tokens.** Named colors and fonts that elements reference, so one change restyles a board. Token values must be literals. Color tokens can have light and dark values, with a light, dark or auto preview mode.
- **Components.** **Create Component** turns a Frame into a master. Instances follow the master, can override text and colors locally, and can be reset (**Reset Overrides**), unlinked (**Detach Instance**) or traced back (**Go to master**). **Remove Component** unlinks a master. Library components create real masters, and the library includes a UI kit and phone, iPhone SE, Android phone, tablet, iPad Pro, browser and desktop device frames.
- **Auto layout.** A Frame can arrange its children in a row or column with gap, padding and alignment. Children are `fixed`, `hug` their content or `fill` the space, Frames can nest, and resizing a Frame reflows its content. **Move into Frame** and **Move out of Frame** change a child's parent.
- **Icons.** The `icon` element draws a named glyph, recolored with the stroke color and sized freely. Use the icon picker in the tool palette or `icon.search` from an agent.
- **Effects and typography.** Drop and inner shadows, gradients, per-side borders, blend modes, layer and background blur, letter spacing, line height, text case, max lines and bundled fonts (Inter, Roboto, Open Sans, Poppins).
- **Design system.** Named text, effect and color styles linked by elements, number tokens bound to radius, size and opacity, and token colors in shadows and gradients. Auto layout also wraps, lays out grids, aligns single children (`alignSelf`) and respects min and max sizes; children of plain frames can follow resizes through `constraints`.
- **Agents.** All of this is available through `openboard_call` and `ob.call`: `token.*`, `style.*`, `component.*`, `component.instance.*`, `component.instance.override.*`, `font.*`, `icon.search`, `ui.create` (tokenized buttons, inputs, cards, navbars, modals, tables and more), `board.preview` with change diffs and `board.lint` design checks, plus the new fields on `element.create` and `element.update`. See the `design` and `actions` skill topics and [docs/action-coverage.md](docs/action-coverage.md).
- **Export.** SVG, PNG, JPEG, WebP and PDF render all of it through the same renderer as the canvas.

### Icon set license

The embedded icons are 167 icons from [Lucide](https://lucide.dev), taken from `lucide-static`, under the ISC license. Some are derived from Feather (MIT). The icon names are listed in [docs/icon-list.md](docs/icon-list.md) and the license texts are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). An icon whose name is not in the set is kept in the file unchanged.

### Bundled fonts license

Inter, Roboto, Open Sans and Poppins are bundled from the `@fontsource` packages under the SIL Open Font License 1.1; the license texts are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### Schema versions

A board is saved with the lowest `schemaVersion` that can represent it:

- **Version 1**: no mockup features.
- **Version 2**: tokens, token references, components, instances, overrides, `layout`, `sizing`, `ignoreLayout` or `icon` elements.
- **Version 3**: visual effects, typography fields, run colors and weights, registered fonts, named styles, `styleRefs`, `bindings`, `alignSelf`, size limits, `constraints`, or layout `wrap`, `rowGap`, grid `mode` and `columns`.

Older files open without a prompt or an unsaved-changes mark.

**Older builds open newer boards read-only.** A build that predates a schema version shows a "created by a newer version" message, rejects saves and leaves the file untouched, so it can never break component links, layout or styles. Update the extension to edit such boards.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `openboard.defaultExportScale` | `2` | Pixel scale (1 to 4) for raster export. |
| `openboard.defaultExportBackground` | `theme` | `transparent`, `white` or `theme`. |
| `openboard.gridSpacing` | `20` | Grid spacing in board units (4 to 200). |
| `openboard.defaultFontFamily` | `""` | Font for new text; empty uses the editor font. |
| `openboard.autoLayoutDirection` | `horizontal` | Default direction for auto layout. |
| `openboard.showConnectionPoints` | `false` | Always show the connector drag points on element sides. When off, hold Alt (Option) to show them; the tool palette toggle overrides this per window. |
| `openboard.mcp.enabled` | `true` | Open this window's local MCP channel. |

## Agent tools

OpenBoard gives agents a small, fixed surface of **five tools**, the same in VS Code (**Language Model Tools**, `contributes.languageModelTools`, referenceable in chat as `#openboard_execute` and so on) and over MCP:

| Tool | Purpose |
| --- | --- |
| `openboard_workspaces` | List running OpenBoard windows (`workspaceId`, `workspaceName`, `folders`, `ide`). In VS Code: this window plus its open boards. |
| `openboard_read_skill` | Built-in documentation. No `topic` returns the index; topics: `overview`, `elements`, `editing`, `flowcharts`, `export`, `library`, `design`, `code-mode`, `actions`. |
| `openboard_execute` | Run JavaScript in a sandbox with a global `ob` API (code mode, below). Best for multi-step edits. |
| `openboard_call` | Run one action (`element.create`, `connect`, `layout`, `export`, ...) with a JSON `input`. For agents that do not write code. |
| `openboard_save` | Save a board (the active one by default) and return the saved path. |

The descriptions and schemas of the five tools total under 4 KB, so they cost an agent little context; the details live in the skill. Behind them sits one internal registry of 50 actions (`element.{create,update,query,delete,arrange}`, `connect`, `layout`, `import`, `export`, `board.{preview,lint,list,open,create,save,close,summary}`, `schema`, `selection`, `viewport`, `undo`, `redo`, `library.{save,list,insert}`, `token.*`, `style.*`, `font.*`, `component.*`, `icon.search`, `ui.create`, `batch`); the exported API and `openboard.invokeTool` still use the dotted registry names (`openboard.element.create`). `openboard_call` only needs the short form (`element.create`), and its input schemas are in the `actions` skill topic, which is generated from the registry at build time so it cannot drift. A validation error from `openboard_call` returns the schema issues plus a hint to read that topic.

In VS Code, `openboard_execute` always asks for confirmation (it shows the start of the script) and `openboard_call` asks for destructive actions (delete, close, undo, redo, cut). MCP calls show no extra dialog; your agent's own confirmations apply.

### The skill

`openboard_read_skill` is the one place agents learn how OpenBoard works: concepts (boards, elements, ids, z-order, frames, edges, undo, the `workspace` parameter), every element type and property, editing, flowcharts and Mermaid import, export, the library, code mode with the full TypeScript declarations of `ob`, and every action with its input schema. The hand-written prose lives in `src/mcp/skill/*.md`; the element, action and `ob` reference parts are generated from the element schemas and the registry by `npm run build` into `dist/mcp-skill.json`. Over MCP each topic is also an MCP resource, `openboard://skill/<topic>`.

### Code mode (`openboard_execute`)

```js
// openboard_execute { code: "..." }
const [a, b] = await ob.board().create([
  { id: "a", type: "flowNode", text: "Start" },
  { id: "b", type: "flowNode", text: "Done" },
]);
await ob.board().connect(a, b, { label: "go" });
await ob.board().layout({ direction: "LR" });
return { ids: [a, b], total: (await ob.board().query({})).total };
```

The code is the body of an async function; its JSON-serializable return value is the result and `console.log/warn/error` output comes back as `logs`. `ob` offers `boards()`, `board(path?)` (handle with `summary`, `query`, `get`, `create`, `update`, `remove`, `arrange`, `connect`, `layout`, `importMermaid`, `library`, `insertComponent`, `viewport`, `export`, `save`) and `call(action, input)` for any registry action.

- **One undo step, all or nothing.** All edits of one run are applied live (later reads see earlier writes) but recorded as a single undo entry per board; if the code throws, times out or hits a limit, everything is rolled back and the board is unchanged. (`save()` inside a script commits the pending edits first, so it splits the undo history; call `openboard_save` after the run instead.)
- **Sandbox.** The code runs in a QuickJS WebAssembly sandbox (`quickjs-emscripten`): only standard JavaScript plus `ob` and `console` exist. There is no `require`, `import`, `process`, `fetch`, file system, network or timers, and the sandbox has no route to the host except `ob`.
- **Limits.** Wall-clock `timeoutMs` (default 10 s, max 60 s), 64 MB memory, 512 KB call stack, about 512 KB of result and 64 KB of logs. A violation returns an error with a code (`timeout`, `memory`, `stack`, `result_too_large`, `script_error`) and rolls back. `ob` calls run one at a time, in call order.
- Over MCP the sandbox runs in the MCP server process and talks to the window over the local channel inside one transaction; in VS Code it runs inside the extension host and calls the registry directly.

### Exported API

The extension exports `{ list, describe, invoke }`:

```ts
const ext = vscode.extensions.getExtension('baebranch.openboard');
const api = await ext?.activate();
api.list();                                   // string[] of tool names
api.describe('openboard.element.create');     // description + input/output schema
await api.invoke('openboard.board.create', { path: 'file:///work/plan.openboard' });
await api.invoke('openboard.element.create', {
  board: 'file:///work/plan.openboard',
  elements: [{ type: 'rectangle', x: 0, y: 0, width: 160, height: 80 }],
});
```

### `openboard.invokeTool` command

```ts
await vscode.commands.executeCommand('openboard.invokeTool', 'openboard.board.list', {});
await vscode.commands.executeCommand('openboard.invokeTool', 'openboard.element.query', {
  board: 'file:///work/plan.openboard',
  type: 'rectangle',
});
```

## MCP server

Agents in any VS Code or Open VSX IDE (Kiro, Cursor, VS Code with any agent, Claude Code and others) can use the same five tools over MCP, even if they do not support `vscode.lm` tools. The bundled MCP stdio server (`dist/mcp.js`) lists the tools and serves the skill (as tools and as `openboard://skill/<topic>` resources) without any IDE window running, runs `openboard_execute` scripts in its own sandbox, and forwards the tool calls to the right OpenBoard window. Its `instructions` tell the agent to read the skill first, prefer `openboard_execute` for multi-step edits, pass `workspace` when several windows are open, and save with `openboard_save`. The server needs `dist/quickjs.wasm` next to `dist/mcp.js` (the extension package includes it).

**VS Code 1.101+ (automatic).** OpenBoard registers itself as an MCP server provider (`contributes.mcpServerDefinitionProviders`). The server appears under MCP servers and defaults to the workspace of its own window. It launches with the IDE's own runtime (`ELECTRON_RUN_AS_NODE=1`), so no separate Node install is needed. On hosts without this API (for example Kiro, older VS Code) the extension logs a note and skips it.

**Other agents (copy config).** Run **OpenBoard: Copy MCP Server Config** and paste the snippet into your agent's MCP configuration, for example `~/.kiro/settings/mcp.json` or `.kiro/settings/mcp.json` (Kiro), `~/.cursor/mcp.json` (Cursor), or `claude mcp add-json openboard '<snippet>'` / `.mcp.json` (Claude Code):

```json
{
  "mcpServers": {
    "openboard": {
      "command": "node",
      "args": ["/home/you/.openboard/bin/openboard-mcp.js"]
    }
  }
}
```

The command is `node` when it is on `PATH`; otherwise the IDE executable is used together with `"env": { "ELECTRON_RUN_AS_NODE": "1" }`. The args point at a stable launcher (`~/.openboard/bin/openboard-mcp.js`) that the extension rewrites on activation, so updating the extension does not break the config. OpenBoard never edits other tools' config files.

**Choosing a window.** Every IDE window runs OpenBoard independently, with its own boards and workspace id. `openboard_execute`, `openboard_call` and `openboard_save` accept an optional `workspace` argument: a workspace id from `openboard_workspaces`, or an absolute path inside the workspace. The window is resolved in this order: `workspace` (id or path), an absolute `board` path in the input, the `OPENBOARD_WORKSPACE_ID` environment variable (set by the VS Code auto-registration), the only running window, otherwise an error that lists the running workspaces and asks for `workspace`.

**Settings and security.** `openboard.mcp.enabled` (default `true`) opens or closes this window's channel at runtime.

- Each window listens only on a local endpoint: a named pipe on Windows (`\\.\pipe\openboard-<random>`) or a Unix socket in `~/.openboard/run/` (mode 0600, directory 0700). It never opens a TCP port.
- Instance records in `~/.openboard/instances/` (mode 0600, directory 0700) hold the endpoint and a random 32-byte token per window. Requests with a wrong token are rejected. Records are removed when the window closes, and stale ones are pruned.
- Calls go through the same registry pipeline as the exported API, including the workspace trust gate. MCP calls show no extra confirmation dialog; your agent's own confirmations apply.
- Scripts run in a QuickJS WebAssembly sandbox with no network, file or process access (see Code mode). A script's tool calls form a session on the window's channel; a session whose caller disappears is rolled back after 2 minutes, or immediately when the window closes.
- Set `OPENBOARD_HOME` to use a different directory than `~/.openboard`.

## File format

A `.openboard` file is UTF-8 JSON with `schemaVersion`, `meta`, `viewport`, `elements` (in z-order), `assets` (embedded images) and `library` (saved components). `schemaVersion` is 1, 2 or 3 (see [Schema versions](#schema-versions)); older versions are migrated in memory on open. Files over 200 MB, or that are not valid JSON or do not match the schema, are not opened in the board editor (use **Open as Text**). A JSON Schema (`src/core/schema/board.schema.json`) is registered for `*.openboard`, so the text view gets validation and completion.

## Offline and security notes

- No network access (no TCP, HTTP or WebSocket): the webview content security policy blocks remote resources, and no scripts are loaded from the web.
- The webview only receives data through a validated message protocol; board content is never evaluated as code.
- In untrusted workspaces boards can be viewed and edited, but tools that write other files are disabled.
- Writes are atomic (temp file then rename), and external changes to an open file are detected and reconciled.

## Development

```
npm install
npm run build        # builds dist/
npm test
npm run package      # builds schemas + minified bundles, checks the manifest, creates openboard-<version>.vsix
npm run test:integration   # runs test/integration inside a real VS Code
```

`npm test` includes the extension-host scenarios against an in-memory fake `vscode` (test/host/extension.test.ts).
`npm run test:integration` downloads VS Code into `.vscode-test/` on first run, so it needs network once; after that it runs offline. Set `OPENBOARD_VSCODE_EXECUTABLE` to an installed VS Code to skip the download, or `OPENBOARD_VSCODE_VERSION` to pin a version. On Linux CI without a display, run it under `xvfb-run -a`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full contributor guide.

### Publishing

Every push to `main` and every pull request runs the **CI and Release** workflow (`.github/workflows/release.yml`), which verifies the extension on Linux and Windows. On `main`, when the `version` in `package.json` has no `v<version>` tag yet and both verify jobs pass, it packages the extension once, publishes that same `.vsix` to the Visual Studio Marketplace and Open VSX (checking its SHA-256 before each upload), and then creates the tag and a GitHub release with the `.vsix`, its `.sha256` checksum and notes from `CHANGELOG.md`. Pushes that keep an already released version publish nothing. It needs the `VSCE_PAT` and `OVSX_PAT` repository secrets and fails if either is missing.

To publish by hand, use the VS Code tasks `openboard: publish to VS Code Marketplace` and `openboard: publish to Open VSX`, or:

- Visual Studio Marketplace: `npx vsce publish --packagePath openboard.vsix` (needs the `VSCE_PAT` environment variable).
- Open VSX: `npx ovsx publish openboard.vsix` (needs the `OVSX_PAT` environment variable). `ovsx` is a pinned dev dependency, so `npx` runs the local copy.

The **Site** workflow (`.github/workflows/pages.yml`) builds the website and web demo on every pull request and deploys them to GitHub Pages on every push to `main`. It needs **Settings > Pages > Source: GitHub Actions** once.

## Installing from a release

Download `openboard-<version>.vsix` from the [GitHub releases](https://github.com/baebranch/openboard/releases) page and run **Extensions: Install from VSIX...** in VS Code, or `code --install-extension openboard-<version>.vsix`. The release lists its SHA-256, which matches the package on both marketplaces.

## Contributing and security

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Release notes are in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
