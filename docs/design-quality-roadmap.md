# Design quality roadmap

Goal: an AI agent driving OpenBoard through its public tools (MCP actions and the `ob` code-mode API)
can produce refined, production-quality app and web screens without faking visual effects with extra
shapes.

Work is split into vertical slices. Each slice ships across every layer before the next one starts:

- element schema and JSON schema (`src/core/model`, `src/core/schema`), with every new property optional;
- the shared SVG renderer (`src/core/export/svg.ts`), which also drives the canvas, PNG and PDF;
- the Properties panel (`src/webview/properties`);
- the element tools and code mode (`src/core/tools`, `src/codemode`), with clear per-property errors;
- undo/redo (each edit stays one `element.update`, so one history entry);
- skill docs (`src/mcp/skill/*.md`), CHANGELOG and tests.

File format rule for every slice: bump the schema version only when a slice adds stored fields, add an
identity (or real) migration, and keep the serializer writing the lowest version that can represent a
board, so boards that do not use the new feature stay readable by older builds.

Status: Slices 1 to 5 shipped in 0.2.0 (see CHANGELOG.md). Slice 6 is not started.

## Slice 1: shadows, gradients, borders and blending (done)

Highest impact on the "flat and generic" look.

- `shadows`: up to 8 drop and inner shadows per element (x, y, blur, spread, color, opacity), following
  the exact outline and corner radii.
- `fillGradient` / `strokeGradient`: linear, radial and angular, 2 to 16 stops with per-stop opacity.
- `strokeAlign` (`inside` | `center` | `outside`), per-side `borderWidths`, custom `strokeDash`.
- `blendMode` on every type; per-element `opacity` and per-corner `cornerRadii` already existed.
- Schema version 3 with a 2 to 3 identity migration.
- `layerBlur` and `backgroundBlur` (frosted glass), added after Slice 2 started. On the canvas, background
  blur is a CSS `backdrop-filter` layer behind the element's node, shaped like its outline. In exports
  the elements beneath (inside the export) are rendered again, blurred and clipped to the outline.

Known limits, carried into later slices:

- Effect colors are literal hex. Token references for effect colors belong to Slice 4.
- An angular stroke gradient renders as its first stop (SVG has no conic paint server; fills use a
  clipped wedge fan).
- Blend modes on the canvas blend against other nodes through CSS on the node wrapper; in exports they
  blend within the exported SVG.
- Background blur in an export only sees exported elements; an element left out of the scope is not
  behind the glass.

## Slice 2: typography (done)

- `letterSpacing`, `lineHeight`, `paragraphSpacing`, `textTransform`, `textDecoration`, `maxLines` with an
  ellipsis, `textFit: "shrink"` and `textGradient`.
- Per-run `color`, `fontWeight` and `strike`.
- Bundled Inter, Roboto, Open Sans and Poppins (Latin, 400 to 700), loaded into the webview with the
  FontFace API and embedded in exports (only the faces used).
- Project fonts by file (`font.register | list | remove`), stored as board Assets with metrics read from
  the file.
- `cssFontStack` always ends with `sans-serif`; create/update return `warnings` for fonts that are not
  bundled, registered or installed, and the font picker shows the same warning.
- One text layout (`layoutText` / `textLayoutFor`) drives the Renderer, `measure()`, `hug` sizing and the
  on-canvas editor, using real advance widths for bundled and registered fonts.

Known limits:

- No kerning or ligatures in measurement, so widths are within a few percent of the browser.
- Bundled fonts cover Latin only; other scripts use the system fallback font and approximate widths.
- Gradient text with an angular gradient renders as linear.
- The on-canvas editor shows run colors and weights, but has no color or weight control of its own yet;
  agents set them through `runs`.
- Missing-font warnings depend on the installed-font scan; until it finishes, unknown fonts are not
  reported.

## Slice 3: agent ergonomics (done)

- `preview`: return the rendered frame after an edit, with a summary of what changed.
- Lint tool: text overflow, overlaps, missing fonts, inconsistent spacing, low contrast (WCAG ratios),
  off-grid positions, hard-coded colors that should be tokens.
- Batch operations with per-operation errors (failing element and property) instead of silent
  whole-script rollbacks.

Shipped:

- `board.preview` returns a `snapshot` id; passing it back as `compareTo` adds `changes` (ids added,
  removed and changed, plus a one-line summary). Snapshots live in memory (the last few per board).
- `board.lint` (read-only) with the rules text-overflow, overlap, missing-font, approximate-font,
  low-contrast, off-grid, inconsistent-spacing, hard-coded-color and empty-text. Findings carry a
  `fix` for `element.update` when one is obvious.
- `batch` with `continueOnError: true`: each operation runs in its own transaction, the successful ones
  form one undo step, and `errors` lists index, tool, code and reason per failure.
- Code mode: `preview`, `lint`, `batch`, `attempt`, `fonts`, `registerFont`, style helpers and `ui.*`.
  Skill topic `design` and server instructions describe the preview and lint loop.

## Slice 4: tokens, modes and styles (done)

- Variables for colors (light/dark), numbers, strings and fonts, applicable to any property, including
  shadow, gradient and border colors and radii and spacing.
- Theme switching for a whole board with one mode change.
- Reusable text styles, effect styles and color styles.

Shipped:

- Shadow colors and gradient stops accept `token:<name>` and follow the token mode.
- `bindings: { property: "token:<name>" }` ties cornerRadius, strokeWidth, opacity, blurs and the
  numeric typography fields to number tokens. Applied by a Style_Pass that runs first in the derived
  geometry pass, so `token.update` restyles everything in one undo step.
- Named styles (`BoardDocument.styles`, kinds text, effect and color) with `style.create | update |
  delete | list | apply`, linked per slot through `styleRefs`. Setting a property a linked style owns
  unlinks that slot; deleting a style unlinks and keeps the values.

Limits: properties keep plain values (the binding writes them), so a binding is not a general
"any field accepts a token" mechanism; string variables were not added; border colors use the stroke
color (which already takes tokens).

## Slice 5: layout and UI helpers (done)

- Full auto-layout: wrap, per-child alignment, min/max sizes, constraints (pin, scale), grid layout,
  reliable `hug` / `fill` for nested frames and text.
- Device frame presets (iPhone, Android, tablet, desktop) with status bars and safe areas.
- `ob.ui.button()`, `card()`, `input()`, `navbar()`, `modal()`, `table()` producing tokenized,
  well-spaced components from a theme.

Shipped:

- `layout.wrap` and `layout.rowGap`; `layout.mode: "grid"` with `columns`; child `alignSelf`
  (including `stretch`) and `minWidth` / `maxWidth` / `minHeight` / `maxHeight` (fill space is re-shared
  when a child is clamped); `constraints` for children of frames without layout, applied when
  element.update resizes the frame. The panel edits wrap, grid mode, columns, row gap, align self and
  size limits.
- Device presets `iphone se` (375x667), `android phone` (412x915), `ipad pro` (1024x1366) and
  `desktop` (1920x1080) next to phone, tablet and browser.
- `ui.create` / `ob.board().ui.<component>()` for button, input, card, navbar, modal, table, badge,
  avatar, toggle, tabs and list: Auto Layout frames, Inter, soft shadows with token colors, radii bound
  to number tokens and a seeded light and dark theme.
- Fixed the built-in UI kit rendering at 1% opacity (its style opacity was 1 on a 0 to 100 scale).

Limits: grid cells fill in z-order (no explicit row/column placement or spans); wrapping stacks give a
main-axis `fill` child a whole line; constraints apply to element.update resizes (not to the layout
pass or instance sync); device presets have status bar icons but no safe-area guides.

## Slice 6 and later

- Components with variants and properties (boolean, text, instance swap), nested instances, slots,
  library import from another `.openboard` file.
- Vector path tool (bezier points, boolean union/subtract/intersect), editable SVG import, SVG export
  that keeps vectors.
- Full Lucide set plus importers for Material, Phosphor and Heroicons, with better search matches.
- Image crop, fit modes, masks, rounded images and placeholders.
- Output quality: pixel snapping, 2x/3x export matching the on-screen render.
- Code export: HTML/CSS or React snippet for a frame, and a JSON spec of tokens.

## Acceptance (after Slice 5)

Recreate three reference screens (a mobile chat screen, a desktop dashboard with tables and charts, a
settings form) using only the public tool API. Each shows soft shadows, gradients, correct fonts,
consistent spacing from tokens, and dark mode through one token-mode switch. Compare them with the
same screens built in another design tool and list the remaining visual gaps.
