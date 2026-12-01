# Designing polished UI mockups

A workflow and the building blocks for mockups that look finished: tokens for every color, radius and spacing value, named styles for text and elevation, Auto Layout instead of hand-placed coordinates, ready-made UI components, and a check loop with preview and lint.

## Workflow

1. Start from a device frame: `library.insert` with `phone`, `iphone se`, `android phone`, `tablet`, `ipad pro`, `browser` or `desktop` (exact sizes, clipped, status bar icons).
2. Theme first: colors, radii and spacing as tokens (`token.create`). `ui.create` seeds a full theme (`surface`, `surface-muted`, `border`, `text-primary`, `text-muted`, `accent`, `accent-subtle`, `on-accent`, `danger`, `success`, `shadow`, `radius-sm|md|lg`, `space-xs|sm|md|lg`, `font-ui` = Inter) the first time and keeps values the board already has. Colors may hold `{ light, dark }`.
3. Build screens from Auto Layout frames (`layout`) and `ui.create` components instead of absolute coordinates. Use `sizing` (`hug`, `fill`), `alignSelf`, `minWidth` / `maxWidth`, wrapping stacks and grids.
4. Share text and elevation through named styles (`style.create`, `style.apply`), and numeric values through `bindings` to number tokens.
5. Check: `board.preview` after each step (pass the previous `snapshot` as `compareTo` to see which ids changed), and `board.lint` before you finish (text overflow, overlaps, missing fonts, contrast, inconsistent spacing, hard-coded colors that match tokens). Apply the `fix` objects it suggests with `element.update`.
6. Check dark mode: `board.preview` with `tokenMode: "dark"`.

## UI components (`ui.create`)

`ui.create { component, x?, y?, parentId?, ... }` (code mode: `board.ui.<component>(props)`) inserts a tokenized component built from Auto Layout frames, Inter text and soft shadows. It returns the root `id`, every created id and `tokensCreated`.

| component | props it reads |
| --- | --- |
| `button` | label, variant (primary, secondary, ghost, danger, success), size (sm, md, lg), icon, width |
| `input` | label, placeholder, value, icon, width |
| `card` | title, text, action (adds a button), width |
| `navbar` | title, items, active, action, width |
| `modal` | title, text, confirm, cancel, variant (danger makes the confirm button red), width |
| `table` | columns, rows, width |
| `badge` | label, variant, icon |
| `avatar` | label (initials), size |
| `toggle` | checked, label |
| `tabs` | items, active |
| `list` | items, icon, width |

Pass `parentId` of a Layout_Frame to drop the component into a stack or grid. Changing a token (for example `accent` or `radius-md`) restyles every component.

## Named styles (`style.*`)

A style is a named set of properties. Kinds and their properties:

- `text`: fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, paragraphSpacing, textTransform, textDecoration.
- `effect`: shadows, layerBlur, backgroundBlur.
- `color`: color (a color or `token:<name>`) and/or gradient.

Elements link styles per slot with `styleRefs: { text?, effect?, fill?, stroke?, textColor? }` (or `style.apply { ids, slot, name }`). While linked, the style's properties are written onto the element and `style.update` restyles every linked element in one undo step. Setting a property the style owns (for example `fill` on an element linked to a fill style) unlinks that slot, so explicit values always win. `style.delete` unlinks and keeps the current values.

## Number-token bindings

`bindings: { <property>: "token:<name>" }` ties a numeric property to a numbers token: `cornerRadius`, `strokeWidth`, `opacity`, `layerBlur`, `backgroundBlur`, and on text elements `fontSize`, `letterSpacing`, `lineHeight`, `paragraphSpacing`, `maxLines`. The token value is clamped to the property's range (corner radius to half the shorter side). `token.update` propagates; setting the property directly removes its binding; `{ bindings: { cornerRadius: null } }` removes one binding.

Effect colors (shadow `color`, gradient stop `color`) also accept `token:<name>`, so elevation follows light and dark mode.

## Layout additions

- `layout.wrap: true` starts a new line when the next child does not fit; `layout.rowGap` (default `gap`) separates lines. Children keep their reading order (line by line, then along the line). In a wrapping stack a `fill` child takes a whole line.
- `layout.mode: "grid"` with `layout.columns` (1 to 100): equal columns separated by `gap`, rows by `rowGap`. Cells fill left to right in z-order (reorder with `arrange` `zorder`); `fill` width takes the column width; `mainAlign` places a child inside its cell horizontally and `crossAlign` / `alignSelf` vertically.
- Child `alignSelf: "start" | "center" | "end" | "stretch"` overrides the frame's `crossAlign`; `stretch` fills the cross axis (the line, in a wrapping stack).
- Child `minWidth` / `maxWidth` / `minHeight` / `maxHeight` limit `hug` and `fill` sizes; fill space is re-shared among the other fill children.
- Child `constraints: { horizontal: left | right | leftRight | center | scale, vertical: top | bottom | topBottom | center | scale }` decide how it follows a resized (non-layout) frame when element.update changes the frame's width or height.

## Example

```js
const b = ob.board();
const page = await ob.call("library.insert", { component: "desktop", x: 0, y: 0 });
const root = page.ids[page.ids.length - 1]; // the instance; the master comes first
await b.create([{ id: "content", type: "frame", name: "Content", parentId: root, x: 0, y: 0, width: 1920, height: 1000,
  layout: { direction: "vertical", gap: 32, padding: { top: 0, right: 0, bottom: 48, left: 0 }, mainAlign: "start", crossAlign: "center" },
  sizing: { width: "fixed", height: "hug" } }]);
await b.ui.navbar({ parentId: "content", title: "Acme", items: ["Dashboard", "Projects", "Team"], width: 1920 });
await b.create([{ id: "cards", type: "frame", name: "Cards", parentId: "content", x: 0, y: 0, width: 1040, height: 400,
  layout: { direction: "horizontal", mode: "grid", columns: 3, gap: 24, rowGap: 24, padding: { top: 0, right: 0, bottom: 0, left: 0 }, mainAlign: "start", crossAlign: "start" },
  sizing: { width: "fixed", height: "hug" } }]);
for (const title of ["Revenue", "Active users", "Churn"]) await b.ui.card({ parentId: "cards", title, text: "Last 30 days", width: 330 });
await b.createStyle({ name: "Heading", kind: "text", props: { fontFamily: "Inter", fontSize: 28, fontWeight: 700, letterSpacing: -0.4 } });
const snap = await b.preview({ frameId: root });
const lint = await b.lint({ ids: [root] });
return { snapshot: snap.snapshot, problems: lint.findings.length };
```
