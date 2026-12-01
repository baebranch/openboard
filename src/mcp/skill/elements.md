# Elements

Every element has `id`, `type`, a box (`x`, `y`, `width`, `height`, `rotation`) and a style. Omitted properties take defaults when you create elements (box 100x100 at 0,0; default fill/stroke from the theme).

## Style

Style properties may be given flat on the element (`{ type: "rectangle", fill: "#ffcc00" }`) and, on create, also inside `style: { ... }`. In `update` / `ob.board().update(ids, set)` use flat names only.

- `fill`, `stroke`: `#rgb`, `#rrggbb`, `#rrggbbaa`, or `theme:default` (follows the IDE theme).
- `strokeWidth` (number), `strokeStyle` (`solid` | `dashed` | `dotted`), `opacity` (0 to 100), `cornerRadius` (>= 0, bounded by half the smaller side).
- `cornerRadii`: optional per-corner radii `[topLeft, topRight, bottomRight, bottomLeft]`, four numbers each >= 0 and at most half the smaller side. Valid on `rectangle`, `frame`, `sticky`, `flowNode` and `image`. When present it overrides `cornerRadius`; each corner is independent and a `0` corner is square.

  Example, a card with only the top corners rounded:

  ```json
  { "type": "rectangle", "width": 200, "height": 120, "cornerRadii": [16, 16, 0, 0] }
  ```

- `imageFill`: optional `{ assetId, fit }` painting an image over the fill, clipped to the exact outline (including `cornerRadii` and the ellipse). `fit` is `"cover"` (fill the box, crop the overflow), `"contain"` (whole image visible, may letterbox) or `"stretch"` (distort to the box). Valid on `rectangle`, `ellipse`, `diamond`, `frame`, `sticky` and `flowNode`. Set `imageFill: null` in an update to remove it. If the asset is missing or cannot be decoded, the flat `fill` shows instead; a dangling `assetId` is valid. The asset is stored once and kept while any element, Library entry or `imageFill` references it.

  The easiest way to set one is `import` with `source: "image"` and `fillIds`: it stores the image and sets `imageFill` with fit `"cover"` on those existing elements instead of creating an image element. Every id must exist and support `imageFill`, otherwise nothing is applied. Change `fit` afterwards with an update.

  ```json
  { "source": "image", "data": "<base64>", "fillIds": ["<elementId>"] }
  ```

  ```json
  { "imageFill": { "assetId": "<assetId>", "fit": "contain" } }
  ```

## Visual effects

Use these instead of faking depth with extra rectangles. They render the same on the canvas and in SVG, PNG and PDF exports. All are optional; set any of them to `null` in an update to remove it. Colors in effects (shadow `color`, gradient stop `color`) are hex (`#rrggbb` or `#rrggbbaa`) or a color token reference `"token:<name>"`, which follows the token mode (not `theme:default`). Using any effect saves the board as schema version 3.

- `shadows`: up to 8 `{ type, x, y, blur, spread, color, opacity? }`. `type` is `"drop"` (beneath the element) or `"inner"` (inside it, above the fill). `x`/`y` offset (-1000 to 1000), `blur` (0 to 500, a CSS-style blur radius), `spread` (-500 to 500), `opacity` 0 to 100 (default 100, multiplies any alpha in `color`). The first shadow sits closest to the element. Valid on `rectangle`, `ellipse`, `diamond`, `frame`, `sticky`, `flowNode`. Shadows follow the exact outline, including `cornerRadii`.
- `fillGradient`: `{ type, angle?, center?, stops }`, painted instead of the flat `fill`. `type` is `"linear"`, `"radial"` or `"angular"` (conic). `stops` holds 2 to 16 `{ offset, color, opacity? }` with `offset` 0 to 1. `angle` is in degrees: 0 runs left to right, 90 (the default) top to bottom; on an angular gradient it rotates the start, which is at the top. `center` (`{ x, y }`, fractions 0 to 1, default 0.5, 0.5) places radial and angular gradients. Same element types as `shadows`.
- `strokeGradient`: same shape, painted instead of the stroke color. Also valid on `line` and `arrow`. An angular stroke gradient renders as its first stop.
- `strokeAlign`: `"inside"`, `"center"` (default) or `"outside"`. Inside keeps the stroke within the box, which is what UI cards and inputs want.
- `borderWidths`: `[top, right, bottom, left]`, each 0 to 100. Draws an inside border with different widths per side (a `0` side has no border) in the stroke color or `strokeGradient`, following the corner radii. Overrides `strokeWidth`, `strokeAlign` and dashes. Valid on `rectangle`, `frame`, `sticky`, `flowNode`. Use `[0, 0, 1, 0]` for a bottom divider.
- `strokeDash`: `[dash, gap]` (each 0 to 1000) for a custom dash pattern; overrides the pattern implied by `strokeStyle`. Also valid on `line`, `arrow`, `icon` and `edge`.
- `blendMode`: `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference` or `exclusion`. Valid on every type. Combine with `opacity` for tinted overlays.
- `layerBlur`: blurs the whole element, a CSS blur radius from 0 to 250. Valid on every type. Useful for soft glows behind content.
- `backgroundBlur`: frosted glass, 0 to 250. Blurs whatever is behind the element inside its outline (corner radii included). Combine it with a translucent fill such as `#ffffff99` (light) or `#0f172a99` (dark), and usually an inside hairline stroke. Valid on the same types as `shadows`. In exports only exported elements beneath it are blurred.

  ```json
  { "type": "rectangle", "width": 320, "height": 64, "cornerRadius": 16, "fill": "#ffffff99",
    "backgroundBlur": 20, "stroke": "#ffffff66", "strokeWidth": 1, "strokeAlign": "inside" }
  ```

`cornerRadius` / `cornerRadii` give rounded corners on every rect-like type; ellipses and diamonds keep their own outline.

  A soft elevated card with a subtle top-to-bottom gradient and an inside hairline:

  ```json
  { "type": "rectangle", "width": 320, "height": 180, "cornerRadius": 16,
    "fill": "#ffffff", "stroke": "#e5e7eb", "strokeWidth": 1, "strokeAlign": "inside",
    "fillGradient": { "type": "linear", "angle": 90, "stops": [{ "offset": 0, "color": "#ffffff" }, { "offset": 1, "color": "#f8fafc" }] },
    "shadows": [
      { "type": "drop", "x": 0, "y": 1, "blur": 2, "spread": 0, "color": "#0f172a", "opacity": 8 },
      { "type": "drop", "x": 0, "y": 8, "blur": 24, "spread": -4, "color": "#0f172a", "opacity": 12 }
    ] }
  ```

  A pressed input with an inner shadow and only a bottom border:

  ```json
  { "type": "rectangle", "width": 280, "height": 40, "cornerRadius": 8, "fill": "#f1f5f9", "stroke": "#6366f1",
    "borderWidths": [0, 0, 2, 0], "shadows": [{ "type": "inner", "x": 0, "y": 1, "blur": 3, "spread": 0, "color": "#000000", "opacity": 12 }] }
  ```

## Layout and sizing

A `frame` may carry `layout`, which turns it into a Layout_Frame that arranges its direct children in a stack. `layout` must be given complete (every key is required, unknown keys are rejected); `layout: null` in an update removes it and leaves the children where they are.

- `direction`: `"horizontal"` or `"vertical"`.
- `gap`: space between children, a number from 0 to 1000, or `"token:<name>"` for a `numbers` token.
- `padding`: `{ top, right, bottom, left }`, each a number from 0 to 1000 or `"token:<name>"`.
- `mainAlign`: `"start"` | `"center"` | `"end"` | `"spaceBetween"` (along the stack direction).
- `crossAlign`: `"start"` | `"center"` | `"end"` (across it).
- Optional: `wrap: true` (wrap onto new lines), `rowGap` (space between lines or grid rows, default `gap`; number or token), `mode: "grid"` with `columns` (1 to 100; required for a grid). See topic `design`.

Children of a Layout_Frame may also set `alignSelf` (`start` | `center` | `end` | `stretch`, overriding `crossAlign`) and `minWidth` / `maxWidth` / `minHeight` / `maxHeight` (limits on `hug` and `fill` sizes). Children of a frame without layout may set `constraints: { horizontal, vertical }` (`left` | `right` | `leftRight` | `center` | `scale`, `top` | `bottom` | `topBottom` | `center` | `scale`) to follow the frame when its size changes.

Any element may carry `styleRefs` (links to named styles: `{ text?, effect?, fill?, stroke?, textColor? }`) and `bindings` (numeric properties bound to number tokens: `{ cornerRadius: "token:radius-md" }`). Both are explained in topic `design`; `null` removes one entry or, for the whole map, all of them.

Defaults used by the editor when enabling layout: horizontal, gap 0, padding 0 on every side, `start` and `start`.

Any element can carry `sizing: { width, height }` (both keys required), each one of:

- `fixed`: the stored `width`/`height` is kept (the default when `sizing` is absent).
- `hug`: the size follows the content. A Layout_Frame hugs its children plus padding; `text`, `sticky` and `flowNode` hug their text.
- `fill`: inside a Layout_Frame, take the available space. On the main axis the leftover space is shared evenly between `fill` children (each at least 1); on the cross axis the child takes the full inner size. A `fill` axis whose parent is not a Layout_Frame behaves as `fixed`, and a `fill` child on the same axis as a `hug` parent behaves as `hug`; the stored value is not changed.

`ignoreLayout: true` on a child of a Layout_Frame leaves it out of the stack: it keeps its own `x`/`y` and does not count toward the gap or size of its siblings. Set `null` to remove either `sizing` or `ignoreLayout`.

Children are ordered along the main axis by their current position, so to reorder them move them (or change `x`/`y`) and the layout re-flows. Rotation is ignored when arranging.

Position, `width` and `height` of arranged children (and of `hug` / `fill` axes) are derived: the layout overwrites them after every edit, so setting them by hand on such an axis has no lasting effect. Change `layout`, `sizing` or the content instead. `layout.gap` and each `layout.padding` side may be `"token:<name>"` for a `numbers` token; `sizing` takes no tokens.

  ```json
  { "type": "frame", "name": "Card", "width": 240, "height": 100,
    "layout": { "direction": "vertical", "gap": 8, "padding": { "top": 16, "right": 16, "bottom": 16, "left": 16 }, "mainAlign": "start", "crossAlign": "start" },
    "sizing": { "width": "fixed", "height": "hug" } }
  ```

  Children are ordinary elements with `parentId` set to the frame, for example a title with `sizing: { "width": "fill", "height": "hug" }` and a badge with `ignoreLayout: true`.

## Text

`text`, `sticky` and `flowNode` hold rich text in `runs: [{ text, bold?, italic?, underline?, strike?, color?, fontWeight? }]`. A run's `color` (hex or `token:<name>`) and `fontWeight` (100 to 900, step 100) override the element's for that run, so one text element can mix weights and colors (for example a bold price next to a muted unit). As a shortcut pass `text: "Hello"` on create or update (replaces all runs). Also `fontFamily`, `fontSize`, `align`.

`fontWeight` (integer 100 to 900 in steps of 100) and `textColor` (`"theme:default"` or a hex color, the same forms as `style.fill`) apply to `text`, `sticky` and `flowNode`. `textColor: "theme:default"` follows the active theme; an explicit hex color is not remapped on theme change.

`textWrap` (`"none"` | `"wrap"`, default `"none"`) applies to `text`, `sticky` and `flowNode`. With `"wrap"`, text breaks at whitespace to fit the element width minus the text padding; a word longer than the line is broken between characters. Explicit newlines always break. Wrapped lines are never clipped, so they can extend below the element bottom: size the element yourself if you need them inside. With `"none"` or omitted, only explicit newlines break lines.

  ```json
  { "type": "sticky", "width": 160, "height": 120, "text": "A long note that wraps inside the sticky", "textWrap": "wrap" }
  ```

### Typography

All optional on `text`, `sticky` and `flowNode`; set `null` to remove one.

- `letterSpacing`: extra space after every character, -50 to 200 canvas units (default 0). Small negative values (-0.2 to -0.5) tighten large headings.
- `lineHeight`: multiple of the font size, 0.5 to 5 (default 1.2).
- `paragraphSpacing`: extra space after each explicit newline, 0 to 1000.
- `textTransform`: `none` | `uppercase` | `lowercase` | `capitalize`. Only the display and measurement change; the stored text keeps its case.
- `textDecoration`: `none` | `underline` | `line-through` for the whole text.
- `maxLines`: integer 1 to 1000. Longer text is cut and the last shown line ends with an ellipsis (…). Use with `textWrap: "wrap"` for card descriptions and table cells.
- `textFit`: `shrink` lowers the rendered font size (to a minimum of 1) until the text fits the element box; the stored `fontSize` is unchanged.
- `textGradient`: gradient text, the same shape as `fillGradient`. An angular gradient renders as linear along its angle. Runs with their own `color` keep it.

  ```json
  { "type": "text", "width": 320, "height": 40, "fontFamily": "Inter", "fontSize": 32, "fontWeight": 700, "letterSpacing": -0.5,
    "textGradient": { "type": "linear", "angle": 0, "stops": [{ "offset": 0, "color": "#6366f1" }, { "offset": 1, "color": "#ec4899" }] },
    "runs": [{ "text": "Ship faster " }, { "text": "today", "fontWeight": 800 }] }
  ```

### Fonts

Use a bundled family for anything that must look the same everywhere: `Inter`, `Roboto`, `Open Sans` or `Poppins` (weights 400, 500, 600, 700; Latin characters). They ship with OpenBoard, render on the canvas and in every export (embedded in SVG, PNG and PDF), and measure with their real advance widths. Generic CSS families (`sans-serif`, `serif`, `monospace`, `system-ui`) are always available.

Any other family renders only where it is installed, and falls back to `sans-serif` (never to serif) elsewhere. When a create or update sets a font that is not bundled, registered or installed, the result has a `warnings` array that names the elements and the font. To use a brand font everywhere, register its file with the board:

```json
{ "action": "font.register", "input": { "data": "<base64 .ttf, .otf, .woff or .woff2>" } }
```

Family, weight and style come from the file (override with `family`, `weight`, `style`). The file is stored in the board, embedded in exports and measured with its own metrics. `font.list` shows the bundled, registered and generic families; `font.remove` deletes registered faces.

### Text_Measurer

`measure({ text, fontFamily, fontSize, fontWeight?, availableWidth, letterSpacing?, lineHeight?, paragraphSpacing?, textTransform?, maxLines? })` in `src/core/text` returns `{ ok: true, value: { lines, widestLine, height, truncated, approximate } }` or `{ ok: false, error }`. It uses the same layout as the Renderer and the auto-layout `hug` sizing. Bundled and registered families measure with their real advance widths (kerning is not applied, so widths are within a few percent of the browser). Other families use a built-in glyph table and report `approximate: true`. `fontSize` must be a finite number above 0 and `availableWidth` finite or `Infinity` (no wrapping).

## Notes per type

- `rectangle`, `ellipse`, `diamond`, `line`, `arrow`: plain shapes.
- `freehand`: a stroke; `points` are relative to x,y; `p` is pressure 0 to 1.
- `text`: free text without a background. `sticky`: coloured note.
- `image`: references an `assetId` stored in the board; import pictures with `import` (`source: "image"`), do not create them by hand.
- `frame`: `name` and optional `preset`; children point to it with `parentId`. Optional `clipContent` (boolean, default `false`) clips descendants to the frame bounds when `true`; descendants of nested clipping frames are clipped to the intersection of all of them. Edges are never clipped, and pointer hits on a clipped-away part of a descendant fall through to what lies beneath. Applies to `frame` only.
- Component master: a `frame` with `component` (the master name). Create one with `component.create`. Never set `component` or `instanceOf` by hand.
- Component instance: a `frame` with `instanceOf` (the master id). Its children are derived from the master with ids `<instanceId>::<masterChildId>` and follow master edits; do not edit their geometry directly. Per-property differences are stored in the instance `overrides`.
- `icon`: a vector glyph from the built-in icon set (a curated Lucide subset), drawn from `name` (1 to 64 characters, for example `"search"`). It defaults to 24x24 with stroke width 2 and uses the element stroke color and width. Find names with the `openboard.icon.search` tool (`{ keyword }`, case-insensitive over names and keywords, at most 50 names, alphabetical; it needs no board). A `name` outside the set is still valid and kept as written, but it renders a placeholder glyph instead of failing. In an instance, override the icon with the `icon` override key (it changes only that instance's child `name`).

  ```json
  { "type": "icon", "name": "search", "x": 40, "y": 40 }
  ```

- `flowNode`: a flowchart box. `preset` picks the shape: startEnd (pill), process, decision (diamond), inputOutput (parallelogram), database, document, annotation.
- `edge`: `sourceId`, `targetId`, `routing`, arrowheads, `label` (max 200 chars). Prefer `connect` over creating edges by hand; edges cannot connect to edges.

Some properties are validated against ranges; a bad value fails the whole call and nothing changes. Unknown properties for a type are rejected with `unknown_property`.

<!-- generated -->
