# Actions (`openboard_call`)

`openboard_call` runs one action: `{ "action": "element.create", "input": { ... }, "workspace": "..." }`. `input` is the action's JSON object below. Add `board` (path) to target a specific board; the default is the active board. Errors come back as `{ error: { code, message, issues?, hint? } }`; fix the input and retry. The same actions are available in code mode as `ob.call(action, input)`.

Types: `T?` is optional; `a | b` is a choice; `/* n..m */` is the allowed range or length.

## Mockup examples

One sequence, each line one `openboard_call` (`action` plus `input`). Tokens first:

```json
{ "action": "token.create", "input": { "category": "colors", "name": "brand", "value": "#1971c2" } }
{ "action": "token.update", "input": { "category": "colors", "name": "brand", "value": "#e8590c" } }
{ "action": "token.rename", "input": { "category": "colors", "name": "brand", "newName": "primary" } }
{ "action": "token.list", "input": { "category": "colors" } }
{ "action": "token.mode", "input": { "mode": "dark" } }
{ "action": "icon.search", "input": { "keyword": "arrow" } }
```

A card using every Mockup field: a clipping Layout_Frame with rounded top corners, text styling, an icon, a `fill` child and one child left out of the stack:

```json
{ "action": "element.create", "input": { "elements": [
  { "id": "card", "type": "frame", "name": "Card", "x": 0, "y": 0, "width": 240, "height": 100,
    "cornerRadii": [16, 16, 0, 0], "clipContent": true,
    "layout": { "direction": "vertical", "gap": 12, "padding": { "top": 16, "right": 16, "bottom": 16, "left": 16 }, "mainAlign": "start", "crossAlign": "start" },
    "sizing": { "width": "fixed", "height": "hug" } },
  { "id": "title", "type": "text", "parentId": "card", "text": "Hello", "fontWeight": 700, "textColor": "token:primary", "textWrap": "wrap" },
  { "id": "ico", "type": "icon", "parentId": "card", "name": "arrow-right" },
  { "id": "hero", "type": "rectangle", "parentId": "card", "height": 80, "sizing": { "width": "fill", "height": "fixed" } },
  { "id": "badge", "type": "ellipse", "parentId": "card", "x": 200, "y": 8, "width": 24, "height": 24, "ignoreLayout": true }
] } }
{ "action": "element.update", "input": { "ids": ["hero"], "set": { "imageFill": { "assetId": "<assetId>", "fit": "cover" } } } }
```

Visual effects on the same card: soft layered drop shadows, an inside hairline and a gradient hero. Remove one with `null`:

```json
{ "action": "element.update", "input": { "ids": ["card"], "set": {
  "fill": "#ffffff", "stroke": "#e5e7eb", "strokeWidth": 1, "strokeAlign": "inside",
  "shadows": [
    { "type": "drop", "x": 0, "y": 1, "blur": 2, "spread": 0, "color": "#0f172a", "opacity": 8 },
    { "type": "drop", "x": 0, "y": 12, "blur": 32, "spread": -8, "color": "#0f172a", "opacity": 16 }
  ] } } }
{ "action": "element.update", "input": { "ids": ["hero"], "set": {
  "fillGradient": { "type": "linear", "angle": 135, "stops": [{ "offset": 0, "color": "#6366f1" }, { "offset": 1, "color": "#ec4899" }] } } } }
{ "action": "element.update", "input": { "ids": ["badge"], "set": { "shadows": null, "blendMode": "multiply" } } }
```

Typography and fonts: a heading in a bundled font with mixed runs, a two-line description, and a brand font registered from its file:

```json
{ "action": "element.create", "input": { "elements": [
  { "id": "h", "type": "text", "fontFamily": "Inter", "fontSize": 28, "fontWeight": 700, "letterSpacing": -0.4,
    "runs": [{ "text": "$49" }, { "text": " / month", "fontWeight": 400, "color": "#64748b" }] },
  { "id": "d", "type": "text", "y": 40, "width": 240, "height": 40, "fontFamily": "Inter", "fontSize": 14, "lineHeight": 1.45,
    "textWrap": "wrap", "maxLines": 2, "text": "Everything in Starter, plus unlimited projects and priority support." }
] } }
{ "action": "font.register", "input": { "data": "<base64 font file>" } }
{ "action": "font.list", "input": {} }
```

When a result has `warnings` (for example a font that will render as sans-serif), fix them: switch to a bundled family or register the font.

An invalid effect names the failing element and property (for example `element card: "style.shadows (frame)[0].blur" must be a number from 0 to 500`) and changes nothing.

Derived geometry: the layout (and any instance sync) runs after each edit, in the same undo step. The result lists `geometryChanges: { count, ids, truncated }`; call `element.query` with those ids to read the arranged positions instead of computing them.

Components, then cleanup:

```json
{ "action": "component.create", "input": { "ids": ["card"], "name": "Card" } }
{ "action": "component.list", "input": {} }
{ "action": "component.instance.create", "input": { "master": "card", "x": 400, "y": 0 } }
{ "action": "component.instance.override.set", "input": { "id": "<instanceId>::title", "property": "text", "value": "Other" } }
{ "action": "component.instance.override.reset", "input": { "id": "<instanceId>", "childId": "title", "property": "text" } }
{ "action": "component.instance.detach", "input": { "id": "<instanceId>" } }
{ "action": "component.remove", "input": { "id": "card" } }
{ "action": "token.detach", "input": { "category": "colors", "name": "primary" } }
{ "action": "token.delete", "input": { "category": "colors", "name": "primary" } }
```

Design system and checks (topic `design`): tokenized UI components, named styles, number-token bindings, a preview diff, lint and a tolerant batch:

```json
{ "action": "ui.create", "input": { "component": "card", "x": 0, "y": 0, "title": "Pro plan", "text": "For growing teams.", "action": "Upgrade" } }
{ "action": "ui.create", "input": { "component": "button", "parentId": "<cardId>", "label": "Compare plans", "variant": "secondary" } }
{ "action": "style.create", "input": { "name": "Heading", "kind": "text", "props": { "fontFamily": "Inter", "fontSize": 28, "fontWeight": 700 } } }
{ "action": "style.apply", "input": { "ids": ["h"], "slot": "text", "name": "Heading" } }
{ "action": "style.update", "input": { "name": "Heading", "kind": "text", "props": { "fontSize": 32 } } }
{ "action": "token.create", "input": { "category": "numbers", "name": "radius", "value": 12 } }
{ "action": "element.update", "input": { "ids": ["hero"], "set": { "bindings": { "cornerRadius": "token:radius" } } } }
{ "action": "board.preview", "input": { "frameId": "card" } }
{ "action": "board.preview", "input": { "frameId": "card", "compareTo": "<snapshot from the previous preview>" } }
{ "action": "board.lint", "input": { "ids": ["card"] } }
{ "action": "batch", "input": { "continueOnError": true, "operations": [
  { "tool": "openboard.element.update", "input": { "ids": ["h"], "set": { "y": 8 } } },
  { "tool": "openboard.element.update", "input": { "ids": ["gone"], "set": { "x": 0 } } }
] } }
```

<!-- generated -->
