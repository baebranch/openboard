# Code mode (`openboard_execute`)

Write the body of an async function. Use `await`, `return` a JSON-serializable value (that is the result) and `console.log` for notes (returned as `logs`). A global `ob` gives access to boards.

```js
const board = ob.board();                 // active board (or the `board` input)
const { counts } = await board.summary();
const ids = await board.create([{ type: "sticky", x: 0, y: 0, text: "Hello" }]);
return { counts, ids };
```

## Transactions

All edits made by one run are applied immediately (later reads see earlier writes) but are recorded as ONE undo entry per board when the code finishes. If the code throws (or times out) every edit is rolled back and the board is unchanged. If you catch an error yourself, the edits made so far are kept. `board.save()` commits pending edits first, so it splits the undo history; call it last or use `openboard_save` after the run.

## Errors

`ob` calls throw `OpenBoardError` with message `[code] message` (and validation issues). Catch to handle expected failures:

```js
try { await ob.board().update(["missing"], { x: 1 }); } catch (e) { console.warn(e.message); }
```

## Sandbox limits

- Plain JavaScript (ES2023) in a QuickJS WebAssembly sandbox. No `require`, `import`, `process`, `fetch`, file system, network, or timers (`setTimeout` does not exist; just `await` the `ob` calls).
- Wall-clock limit: `timeoutMs` (default 10000, max 60000). Memory limit 64 MB, call-stack limit 512 KB. Result limit about 512 KB, logs about 64 KB (extra output is cut). Violations stop the script, roll the edits back and return an error with a code: `timeout`, `memory`, `stack`, `result_too_large`.
- `ob` calls run one after another, in call order, even inside `Promise.all`.
- Keep results small: return counts, ids and short summaries, not whole boards.

## Reference

Declarations of everything available:

<!-- generated -->

## Examples

Grid of labelled boxes:

```js
const cols = 4;
const items = ["a", "b", "c", "d", "e", "f", "g", "h"].map((name, i) => ({
  id: name, type: "rectangle", text: name.toUpperCase(),
  x: (i % cols) * 180, y: Math.floor(i / cols) * 120, width: 140, height: 80, fill: "#e7f5ff",
}));
return await ob.board().create(items);
```

Recolour everything of one kind:

```js
const { items } = await ob.board().query({ type: "rectangle", limit: 500 });
await ob.board().update(items.map((e) => e.id), { fill: "#fff3bf" });
return items.length;
```

Flowchart from data, then layout:

```js
const steps = ["Plan", "Build", "Test", "Ship"];
await ob.board().create(steps.map((s, i) => ({ id: "s" + i, type: "flowNode", text: s })));
for (let i = 0; i < steps.length - 1; i++) await ob.board().connect("s" + i, "s" + (i + 1));
await ob.board().layout({ direction: "LR" });
```

Any action, including ones without a helper:

```js
const { items } = await ob.call("element.query", { type: "frame" });
await ob.call("viewport", { action: "zoomToFit" });
```

Tokens, an auto-layout stack and the derived geometry it reports:

```js
const b = ob.board();
await b.createToken({ category: "colors", name: "brand", value: "#1971c2" });
await b.createToken({ category: "numbers", name: "space", value: 12 });
await b.create([
  { id: "col", type: "frame", name: "Column", x: 0, y: 0, width: 200, height: 100,
    layout: { direction: "vertical", gap: "token:space", padding: { top: 8, right: 8, bottom: 8, left: 8 },
      mainAlign: "start", crossAlign: "start" },
    sizing: { width: "fixed", height: "hug" } },
  { id: "t", type: "text", parentId: "col", text: "Title", fontWeight: 700, textColor: "token:brand", textWrap: "wrap" },
  { id: "i", type: "icon", parentId: "col", name: (await b.searchIcons("search")).names[0] },
  { id: "r", type: "rectangle", parentId: "col", height: 40, cornerRadii: [8, 8, 0, 0], sizing: { width: "fill", height: "fixed" } },
]);
// Layout ran after the create; read the arranged geometry back (never compute it yourself).
const { items } = await b.query({ ids: ["col", "t", "i", "r"] });
return items.map((e) => [e.id, e.x, e.y, e.width, e.height]);
```

Visual effects: keep shared shadow and gradient values in constants (or an effect style) so every card matches. Effect colors are hex or `token:<name>`:

```js
const b = ob.board();
const elevation = [
  { type: "drop", x: 0, y: 1, blur: 2, spread: 0, color: "#0f172a", opacity: 8 },
  { type: "drop", x: 0, y: 8, blur: 24, spread: -4, color: "#0f172a", opacity: 12 },
];
await b.create([
  { id: "card", type: "rectangle", x: 0, y: 0, width: 320, height: 180, cornerRadius: 16,
    fill: "#ffffff", stroke: "#e5e7eb", strokeWidth: 1, strokeAlign: "inside", shadows: elevation },
  { id: "cta", type: "rectangle", x: 24, y: 120, width: 120, height: 40, cornerRadius: 10, strokeWidth: 0,
    fillGradient: { type: "linear", angle: 135, stops: [{ offset: 0, color: "#6366f1" }, { offset: 1, color: "#8b5cf6" }] },
    shadows: [{ type: "inner", x: 0, y: 1, blur: 0, spread: 0, color: "#ffffff", opacity: 25 }] },
  { id: "divider", type: "rectangle", x: 0, y: 60, width: 320, height: 1, stroke: "#e5e7eb", borderWidths: [0, 0, 1, 0] },
]);
await b.update(["cta"], { shadows: null }); // null removes an effect
```

Typography: keep text styles in constants and use a bundled font. `create` logs a warning (in the run's logs) for a font that will render as sans-serif; `update` returns them as `warnings`:

```js
const b = ob.board();
const body = { fontFamily: "Inter", fontSize: 14, lineHeight: 1.45, textWrap: "wrap" };
await b.create([
  { id: "title", type: "text", fontFamily: "Inter", fontSize: 24, fontWeight: 700, letterSpacing: -0.3, text: "Settings" },
  { id: "desc", type: "text", y: 36, width: 280, height: 40, ...body, maxLines: 2, text: "Manage your account, notifications and billing preferences in one place." },
  { id: "tag", type: "text", y: 84, fontFamily: "Inter", fontSize: 11, fontWeight: 600, letterSpacing: 0.8, textTransform: "uppercase", text: "beta" },
]);
const u = await b.update(["title"], { fontFamily: "Poppins" });
if (u.warnings) return u.warnings;
```

Components, instances, overrides and detach:

```js
const b = ob.board();
await b.createComponent({ ids: ["col"], name: "Column" });
const inst = await b.createInstance({ master: "col", x: 400, y: 0 });
await b.setOverride({ id: inst.id + "::t", property: "text", value: "Other" });
await b.resetOverride({ id: inst.id, childId: "t", property: "text" });
await b.detachInstance(inst.id);
await b.tokenMode("dark");
return await b.components();
```

UI components, named styles, bindings, then check the work (topic `design` has the details):

```js
const b = ob.board();
const form = await b.ui.card({ x: 0, y: 0, title: "Sign in", text: "Use your work account.", width: 360 });
await b.ui.input({ parentId: form.id, label: "Email", placeholder: "you@company.com", width: 312 });
await b.ui.button({ parentId: form.id, label: "Continue", variant: "primary", size: "lg", width: 312 });
await b.createStyle({ name: "Elevation 2", kind: "effect",
  props: { shadows: [{ type: "drop", x: 0, y: 12, blur: 32, spread: -8, color: "token:shadow", opacity: 18 }] } });
await b.applyStyle({ ids: [form.id], slot: "effect", name: "Elevation 2" });
await b.updateToken({ category: "numbers", name: "radius-lg", value: 20 }); // every bound radius follows
const first = await b.preview({ ids: [form.id] });
await b.update([form.id], { width: 400 });
const again = await b.preview({ ids: [form.id], compareTo: first.snapshot });
const { findings } = await b.lint({ ids: [form.id] });
return { changed: again.changes?.summary, findings: findings.map((f) => f.message) };
```

Many edits where some may fail, without losing the rest:

```js
const r = await ob.board().batch([
  { tool: "element.update", input: { ids: ["title"], set: { fontSize: 28 } } },
  { tool: "element.update", input: { ids: ["maybe-missing"], set: { x: 0 } } },
], { continueOnError: true });
const res = await ob.board().attempt(() => ob.board().remove("maybe-missing"));
return { failed: r.errors?.map((e) => e.reason), removed: res.ok };
```

Several boards in one run:

```js
const { boards } = await ob.boards();
return boards.map((b) => b.path);
const other = ob.board("/abs/path/other.openboard"); // opens it in the background when needed
```
