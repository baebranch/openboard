# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-03

The first major release. OpenBoard is an infinite canvas for whiteboards, flowcharts, UI and mobile mockups, flyers and slide decks, with a design system, auto layout, export to PNG, SVG, JPEG, WebP and PDF, and five agent tools for AI. From here on the project follows semantic versioning: `.openboard` files written by any 1.x release open in every later 1.x release, and the five agent tools (`openboard_workspaces`, `openboard_read_skill`, `openboard_execute`, `openboard_call`, `openboard_save`) only gain features within 1.x. Boards from 0.x open unchanged.

### Added

- Demo samples: the **Samples** menu in the web demo toolbar loads a dashboard, a mobile app (three phone screens), an A4 flyer, a flowchart with sticky notes and a three-slide deck. Each is built through the same tool calls an agent makes. `demo/?sample=<dashboard|mobile|flyer|flow|deck>` opens a first visit on that sample.
- Website and README: an animated tour of the use cases (light and dark GIFs), a **Use cases** section with mobile app, flyer, dashboard and presentation screenshots, and `scripts/capture-site-assets.mjs` to retake them.

### Changed

- The extension description, README and marketplace keywords now describe OpenBoard as whiteboards, flowcharts and UI mockups with design systems and AI agent tools, not only a whiteboard. The Open With name of the editor is now "OpenBoard", and the extension is also listed in the AI category.
- Canvas performance on large boards with many effects:
  - Panning no longer rebuilds every node on every frame: the canvas projects the view plus a wider margin and rebuilds only when the view leaves it. Nodes and edges that did not change are reused, so they are not re-rendered.
  - The minimap no longer rebuilds its rectangles while panning, hovering or dragging.
  - Shadows, layer blur, background blur and blend modes are switched off while zooming, and on the elements being dragged, resized or rotated, and come back when the gesture ends. Exports are unaffected.

## [0.2.0] - 2026-11-30

Design quality for mockups, especially ones built by AI agents: visual effects, real typography and bundled fonts, a design system (styles, token bindings, UI components), richer auto layout, and agent tools to preview, diff and lint a design. Plus a website with a live demo of the editor that runs in the browser.

### Added

- Website and live demo at [baebranch.github.io/openboard](https://baebranch.github.io/openboard/): a landing page and the OpenBoard editor running entirely in the browser, with autosave, Open/Save of `.openboard` files, undo/redo, light and dark mode and a sample dashboard.
- WebMCP: in browsers that support it, the demo registers the five agent tools with `document.modelContext`, so a browser agent can build boards in the page. Scripts and destructive actions ask for confirmation.

- Visual effects on shapes, frames, stickies and flow nodes, rendered the same on the canvas and in SVG, PNG and PDF exports:
  - `shadows`: up to 8 drop and inner shadows per element (x, y, blur, spread, color, opacity) that follow the exact outline and corner radii.
  - `fillGradient` and `strokeGradient`: linear, radial and angular gradients with 2 to 16 stops.
  - `strokeAlign` (`inside`, `center`, `outside`), per-side `borderWidths`, and custom `strokeDash: [dash, gap]` (also on lines, arrows, icons and edges).
  - `blendMode` on every element type.
- Properties panel controls for all of the above: an **Effects** section with a shadow list, gradient editors under **Fill** and **Stroke**, stroke position, dash and border sides. Every edit is one undo step.
- The element tools and code mode accept the new properties with per-member error messages (for example `"style.shadows (rectangle)[0].blur" must be a number from 0 to 500`); `null` removes an effect. The `elements`, `actions`, `code-mode` and `overview` skill topics document them.

- Blur: `layerBlur` blurs a whole element, and `backgroundBlur` gives frosted glass by blurring what is behind an element inside its outline. On the canvas, background blur uses the browser's backdrop filter; exports render a blurred copy of the elements beneath. Both are in the **Effects** section.
- Typography on text, stickies and flow nodes: `letterSpacing`, `lineHeight`, `paragraphSpacing`, `textTransform`, `textDecoration`, `maxLines` (cut with an ellipsis), `textFit: "shrink"` and `textGradient`. Runs can set their own `color`, `fontWeight` and `strike`, so one text can mix weights and colors. Ctrl/Cmd+Shift+X toggles strikethrough while editing. All of them are in the **Text** section of the properties panel.
- Bundled fonts: Inter, Roboto, Open Sans and Poppins (Latin, weights 400 to 700) ship with OpenBoard. They render on the canvas and are embedded in SVG, PNG and PDF exports, so text looks the same on every machine.
- Project fonts: `openboard.font.register` (or **Add font file…** in the font picker) stores a TTF, OTF, WOFF or WOFF2 file in the board, and `font.list` and `font.remove` manage them. Registered fonts render everywhere and are embedded in exports.
- Font warnings: `element.create` and `element.update` return a `warnings` list when a font is not bundled, registered or installed, and the font picker shows the same warning. Missing fonts fall back to sans-serif, never serif.
- `openboard.board.preview` returns a `snapshot` id; pass it back as `compareTo` to get the ids added, removed and changed since then.
- `openboard.board.lint`: design checks for text overflow, overlaps, missing or approximate fonts, low contrast (WCAG AA), off-grid values, inconsistent spacing, hard-coded colors that match a token and empty text, with suggested fixes.
- `openboard.batch` takes `continueOnError: true`: failing operations are skipped and listed in `errors`, the rest apply as one undo step.
- Named styles: `openboard.style.create`, `update`, `delete`, `list` and `apply` manage text, effect and color styles; elements link them with `styleRefs`, and updating a style restyles every linked element.
- Number-token bindings: `bindings` ties `cornerRadius`, `strokeWidth`, `opacity`, blurs and numeric typography to number tokens. Shadow colors and gradient stops accept color tokens and follow light and dark mode.
- Layout: wrapping stacks (`layout.wrap`, `rowGap`), grids (`layout.mode: "grid"`, `columns`), child `alignSelf`, `minWidth` / `maxWidth` / `minHeight` / `maxHeight`, and `constraints` for children of frames without layout. The properties panel edits wrap, grid mode, columns, row gap, align self and size limits.
- `openboard.ui.create` (code mode `ob.board().ui.<component>()`) inserts tokenized button, input, card, navbar, modal, table, badge, avatar, toggle, tabs and list components with a light and dark theme.
- Device frames: iPhone SE, Android phone, iPad Pro and desktop presets in the library.
- Code mode gains `preview`, `lint`, `batch`, `attempt`, `fonts`, `registerFont` and style helpers; a new `design` skill topic covers the mockup workflow, and the MCP server instructions point agents at the preview and lint loop.
- Connection points: the connector drag points on element sides show while Alt (Option on macOS) is held, or always when pinned with the new **Show connection points** toggle in the tool palette or the `openboard.showConnectionPoints` setting.

### Changed

- Text is measured with real font metrics for bundled and registered fonts, so wrapping, `hug` sizing and the on-canvas editor match what is drawn. Other fonts keep the previous estimate. `hug` now includes the text padding of stickies and flow nodes.
- Board files have schema version 3. Boards that use a visual effect, typography field, registered font, named style, binding or the new layout options are saved as version 3; other boards are still saved as version 1 or 2, so older builds keep opening them. Older builds open version 3 boards read-only.
- Hovering an element with the select tool shows the blue selection box with a thin line instead of the connection dots. Line weight now tells the states apart: 1px on hover, 1.5px for each element of a multi-selection, 2px for the selection box.
- The internal registry has 50 actions (was 40); `openboard_read_skill` has a new `design` topic. The five exposed agent tools are unchanged.
- Only top-level frames show a name label on the canvas and in exports. Nested frames (rows, cards and buttons inside a mockup) no longer draw their names over neighbouring content; the name is still shown in the properties and layers panels.
- The zoom controls sit 2px from the minimap, the same spacing as the properties panel below the export group and the sidebar beside the tool palette.
- The React Flow attribution moved to the bottom-left corner.
- The shared core no longer uses Node APIs: PNG and PDF compression use `fflate`, base64 no longer needs `Buffer`, and hosts supply the QuickJS WebAssembly and font decompression. The extension behaves as before.
- Registering a WOFF2 font where Brotli is unavailable (the web demo) now says to use a TTF, OTF or WOFF file instead.
- The repository, issue and homepage links point to github.com/baebranch/openboard and the new site.

### Fixed

- Built-in library UI kit components (button, input field, card, ...) rendered at 1% opacity.
- Auto layout kept children in the order they were created only by chance. Stacks ordered children by their center, so the parts of a new UI component (all created at one point) were sorted by size, putting a navbar's button before its title or a card's body text above its title. Stacks now order by each child's leading edge, with creation order breaking ties.
- `openboard.ui.create` and `openboard.element.create` without `x`/`y` append a new child to the end of a stack frame. Before, it went to the frame's origin and could land before existing children.

## [0.1.1] - 2026-11-26

### Changed

- The Export dialog uses the properties panel design: a title bar with a close button, **Area** and **Output** sections with compact labels and inputs, and a footer with the size preview, **Cancel** and **Export…** (now with an icon). Dialog buttons match the panel buttons, including hover and focus states.
- The icon picker popup uses the same border, corner radius, shadow and input style as the other panels.

### Fixed

- Exporting a frame from the Export dialog ("A single frame" or "All frames") is cut to the frame's own box. Content that hangs past the frame's edge, such as a cropped screenshot, no longer adds blank space to the image. The same applies to `openboard.export` with `scope: "frame"` or `"allFrames"`.
- The Export dialog's frame list shows frame names instead of ids.
- High contrast themes keep visible borders on the Export dialog's inputs, dropdowns and close button.

## [0.1.0] - 2026-11-25

### Added

- Slides and presentation mode. Every top-level Frame is a slide, numbered in reading order (component masters only when "Include components" is checked). The Slides panel shows numbered previews; **Present** hides all toolbars and steps through the slides with the arrow keys, Space, Home/End or a typed slide number; **Export PDF** writes every slide into one multi-page PDF.
- Board sidebar at the bottom of the tool palette: **Layers** (a searchable tree of every element), **Slides**, **Components** (masters shown as previews) and a button that shows or hides the sidebar.
- Zoom controls beside the minimap: zoom out, zoom in, reset to 100% and zoom to fit.
- Component instances follow the master's fill, stroke, corner radius and other root styles, also after the master is edited. The instance root can override fill, stroke, opacity and image fill.
- `visible` override: hide a child of an instance (and everything inside it), so one master covers states such as a checkbox on or off, a selected chip or a sold-out ticket.
- Export scope `frames` (`frameIds`, default slide order): each frame cut to its own box, as one multi-page PDF or one file per frame.
- Font family picker that lists the generic families and the fonts installed on the machine, each previewed in its own font.
- Mockup design features. Boards that use none of them behave and export exactly as before.
  - Per-corner radius (`cornerRadii`), text weight and text color, text wrapping with measured sizes, image fills, and frame clipping (`clipContent`).
  - Design tokens for colors and fonts (`tokens`, token references, optional light/dark modes).
  - Components: mark a Frame as a component master, place instances, override text and colors per instance, reset overrides, detach, and "Go to master". Library components create real masters, and a built-in UI kit and device frame presets (phone, tablet, browser) ship with the library.
  - Auto layout on Frames (row or column, gap, padding, alignment) with `fixed`, `hug` and `fill` child sizing, nested Frames, and reflow on resize.
  - An `icon` element type backed by an embedded Icon_Set of 167 icons from [Lucide](https://lucide.dev) (ISC license; some icons derive from Feather, MIT). The icon names are in `docs/icon-list.md` and the notices are in `THIRD_PARTY_NOTICES.md`.
  - New agent actions reachable through `openboard_call` and `ob.call`: `token.{create,update,rename,delete,list,detach,mode}`, `component.{create,remove,list}`, `component.instance.{create,detach}`, `component.instance.override.{set,reset}` and `icon.search`. Existing `element.*` actions accept the new fields.
  - Webview commands: Create Component, Remove Component, Detach Instance, Reset Overrides, Go to master, Move into Frame, Move out of Frame, and an icon picker.
  - Export (SVG, PNG, JPEG, WebP, PDF) renders all of the above through the same SVG renderer as the canvas.

### Changed

- Properties panel redesign: collapsible sections (Position, Dimensions, Auto Layout, Appearance, Text, Fill, Stroke), compact inputs with inline labels, color swatches, icon buttons instead of dropdowns for alignment, wrap, stroke style, routing and layout direction, and a thinner scrollbar. Optional values the element does not store (such as text wrap `none`) now show their default instead of an empty field.
- Selection is a blue box with corner grab points and a size badge; an area selection also outlines each selected element. Connection dots show only on hover.
- Text drawn with the theme default color stays readable on what is behind it (its own fill, a filled shape or Frame beneath it, or the canvas), and explicit text colors directly on the canvas switch to black or white when they would be unreadable after a theme change.
- Instances no longer draw the frame name label above them.
- Copy as PNG is offered only while something is selected and confirms when the image is on the clipboard.
- **Schema version 2.** A board is saved as `schemaVersion` 2 only when it uses a version 2 feature (tokens, token references, components, instances, overrides, `layout`, `sizing`, `ignoreLayout` or `icon`). Boards without them still save as version 1, byte for byte as before. Version 1 files open without a prompt and are not marked modified.
- **Older builds open version 2 boards read-only.** A build that predates this release shows a "created by a newer version" message, rejects saves and leaves the file unchanged. Update the extension to edit these boards. Version 1 boards written by older builds keep the Phase 1 fields (`cornerRadii`, `fontWeight`, `textColor`, `textWrap`, `imageFill`, `clipContent`) unchanged.
- The bundled JSON Schema accepts `schemaVersion` 1 and 2 and rejects any other value.

### Fixed

- Exports started from the board (the Export dialog, Export PDF) now ask where to save; before, the file was not written.
- The Export dialog's dropdowns and buttons were squashed by the toolbar's icon-button style.

### Performance

Medians from `npm run test:perf` on one development machine (Windows, i7-10750H, Node 24). The suite applies a 3x tolerance, so a measurement passes when it is under the limit, not necessarily under the budget.

| Measurement | Median | Budget | Limit (3x) |
| --- | --- | --- | --- |
| Open a 5,000-element mockup board (parse and project) | 120 to 165 ms | 3000 ms | 9000 ms |
| Drag a frame, 50 selected on 5,000 elements (per frame) | 2.5 to 6.5 ms | 33.3 ms | 100 ms |
| Token resolution, 1,000 elements | 0.54 to 1.38 ms | 1 ms | 3 ms |
| Measure 10,000 characters of text | 1.0 to 2.4 ms | 20 ms | 60 ms |
| Wrap toggle on 2,500 texts | 9 to 16 ms | 100 ms | 300 ms |
| Sync and layout, 100 instances of 20 children | 296 ms | 250 ms | 750 ms |
| No-op layout pass, 1,000 elements | 0.09 ms | 5 ms | 15 ms |
| Layout of 200 children | 1.1 ms | 50 ms | 150 ms |
| Resize layout, 500-element subtree | 1.2 ms | 100 ms | 300 ms |

Two results are over budget in some runs and only pass because of the 3x tolerance: token resolution (one run measured a 1.38 ms median against the 1 ms budget; another measured 0.54 ms) and sync plus layout of 100 instances (296 ms against 250 ms). Ranges show two runs on the same machine.

## 0.0.1 - 2026-11-20

### Added

- Initial release: whiteboard custom editor for `*.openboard` files.
- Element types: rectangle, ellipse, diamond, line, arrow, freehand, text, image, frame, sticky.
- Export to PNG, SVG, JPEG, WebP and PDF.
- Five agent tools (`openboard_workspaces`, `openboard_read_skill`, `openboard_execute`, `openboard_call`, `openboard_save`) for Language Model Tools and MCP, a built-in skill, and a sandboxed code mode (QuickJS).
- Bundled MCP stdio server with automatic registration on VS Code 1.101+ and an **OpenBoard: Copy MCP Server Config** command for other agents.
- Exported `{ list, describe, invoke }` API and the `openboard.invokeTool` command.
- JSON Schema validation for `*.openboard` files.

[Unreleased]: https://github.com/baebranch/openboard/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/baebranch/openboard/compare/v0.2.0...v1.0.0
[0.2.0]: https://github.com/baebranch/openboard/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/baebranch/openboard/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/baebranch/openboard/releases/tag/v0.1.0
