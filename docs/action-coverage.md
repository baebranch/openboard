# Action coverage

Every user-facing action is performed by a registry tool (Req 13.2, 13.3). The webview builds a tool
input and the host runs it through the same registry the agent uses. `test/action-coverage.test.ts`
checks that every `ActionId` below appears here, maps to an existing tool, and builds valid input.

Note on agent names: tool names below are registry names (dotted); the exported API and
`openboard.invokeTool` use them as is. Language model tools and the MCP server expose only five
polymorphic tools (`openboard_workspaces`, `openboard_read_skill`, `openboard_execute`,
`openboard_call`, `openboard_save`); every registry tool is reached through `openboard_call` by its
short action name (`openboard.element.create` becomes `element.create`) or through `ob.call(...)`
in `openboard_execute`. The enum of `openboard_call` and the `actions` skill topic are generated
from the registry, and `test/action-coverage.test.ts` checks them against it.

## Selection actions (`src/webview/actions.ts`)

| ActionId | User action | Tool |
| --- | --- | --- |
| `copy` | Copy | `openboard.element.arrange` (`copy`) |
| `cut` | Cut | `openboard.element.arrange` (`cut`) |
| `paste` | Paste | `openboard.element.arrange` (`paste`) |
| `duplicate` | Duplicate | `openboard.element.arrange` (`duplicate`) |
| `delete` | Delete | `openboard.element.delete` |
| `group` | Group | `openboard.element.arrange` (`group`) |
| `ungroup` | Ungroup | `openboard.element.arrange` (`ungroup`) |
| `align-left` | Align left | `openboard.element.arrange` (`align`) |
| `align-center` | Align center | `openboard.element.arrange` (`align`) |
| `align-right` | Align right | `openboard.element.arrange` (`align`) |
| `align-top` | Align top | `openboard.element.arrange` (`align`) |
| `align-middle` | Align middle | `openboard.element.arrange` (`align`) |
| `align-bottom` | Align bottom | `openboard.element.arrange` (`align`) |
| `distribute-horizontal` | Distribute horizontally | `openboard.element.arrange` (`distribute`) |
| `distribute-vertical` | Distribute vertically | `openboard.element.arrange` (`distribute`) |
| `bring-to-front` | Bring to front | `openboard.element.arrange` (`zorder`) |
| `bring-forward` | Bring forward | `openboard.element.arrange` (`zorder`) |
| `send-backward` | Send backward | `openboard.element.arrange` (`zorder`) |
| `send-to-back` | Send to back | `openboard.element.arrange` (`zorder`) |
| `nudge` | Nudge with arrow keys | `openboard.element.arrange` (`nudge`) |

## Component context menu entries (`src/webview/palette/contextMenu.ts`)

Each entry is listed only when the selection satisfies the matching tool's preconditions.

| Entry | User action | Tool |
| --- | --- | --- |
| `create-component` | Create Component | `openboard.component.create` |
| `remove-component` | Remove Component | `openboard.component.remove` |
| `detach-instance` | Detach Instance | `openboard.component.instance.detach` |
| `reset-overrides` | Reset Overrides | `openboard.component.instance.override.reset` |
| `go-to-master` | Go to master | none (selects the master and changes the viewport; no history entry) |
| `move-into-frame` | Move into Frame | `openboard.element.arrange` (`moveIntoFrame`) |
| `move-out-of-frame` | Move out of Frame | `openboard.element.arrange` (`moveOutOfFrame`) |

## Gestures and dialogs

| User action | Tool |
| --- | --- |
| Move, resize, rotate, property edits, text edits, crop, alt text | `openboard.element.update` |
| Draw shape, freehand | `openboard.element.create` |
| Erase | `openboard.element.delete` |
| Drag connector | `openboard.connect` (inside `openboard.batch` when combined) |
| Paste Mermaid, import image | `openboard.import` |
| Export dialog | `openboard.export` |
| Create, edit, rename, delete, list, or detach design tokens, or set the token mode (light, dark, auto) | `openboard.token.create`, `openboard.token.update`, `openboard.token.rename`, `openboard.token.delete`, `openboard.token.list`, `openboard.token.detach`, `openboard.token.mode` |
| Create Component, Remove Component, component panel list | `openboard.component.create`, `openboard.component.remove`, `openboard.component.list` |
| Insert Instance, edit or Reset Overrides, Detach Instance | `openboard.component.instance.create`, `openboard.component.instance.override.set`, `openboard.component.instance.override.reset`, `openboard.component.instance.detach` |
| Icon picker search | `openboard.icon.search` |
| Font picker: register a font file, list fonts, remove a registered font | `openboard.font.register`, `openboard.font.list`, `openboard.font.remove` |
| Property panel layout fields (wrap, grid columns, row gap, align self, min/max size) | `openboard.element.update` |

## Agent-only tools

These have no dedicated UI control yet; agents reach them through `openboard_call` or `ob` in code mode.

| Purpose | Tool |
| --- | --- |
| Render a PNG preview and diff against an earlier snapshot (`compareTo`) | `openboard.board.preview` |
| Design checks (overflow, overlap, fonts, contrast, grid, spacing, hard-coded colors) | `openboard.board.lint` |
| Named text, effect and color styles | `openboard.style.create`, `openboard.style.update`, `openboard.style.delete`, `openboard.style.list`, `openboard.style.apply` |
| Insert a tokenized UI component (button, input, card, navbar, modal, table, badge, avatar, toggle, tabs, list) | `openboard.ui.create` |
| Several operations as one undo step, atomic or with `continueOnError` | `openboard.batch` |
