# file-view

A pane that shows a file in a readable form and reloads it within a few seconds whenever the file changes
on disk: Markdown rendered, YAML and JSON as a collapsible tree, and any of them as syntax-colored source.
Cmd/Ctrl-click a path in a terminal and it opens beside that terminal.

![file-view](preview.png)

## What you see

- **Header**, 30px high, across the top: `theme().chrome` background, a 1px `theme().border` line under
  it, 12px text. From left to right:
  - `←` (only after following a link to another file): goes back.
  - The file name, bold, in `theme().foreground`, truncated.
  - `● HH:MM:SS` in `theme().dim`: when the shown content last changed.
  - Tree views only: `Expand` and `Collapse`.
  - The format's view buttons: `Rendered`/`Source` for Markdown, `Tree`/`Source` for YAML and JSON. The
    active one has a `theme().selected` background.
  - `Open…`: the system file picker.
- **Error banner** (only while the file doesn't parse), under the header: `theme().raised` background,
  12px text in `theme().blocked`, for example "Invalid YAML: Unclosed flow collection (line 136) · showing
  the last valid version".
- **Markdown, Rendered**: `TextView.markdown` on `theme().surface`, 14px text, 20px side and 14px
  top/bottom padding, scrolling vertically, selectable. Raw HTML shows as text.
- **Tree** (YAML/JSON): the monospace terminal font (`settings().font_family`) at 13px, 10px padding,
  scrolling. One row per entry, indented 16px per level:
  - Folders (maps and lists): `▾`/`▸`, the key, then `{n}` or `[n]` in `theme().dim`. Folded, the rest of
    the row is a summary in `theme().muted` (`{ id: hook, engine: manim, … }`, `[ a, b, … ]`).
  - Keys in `theme().ansi4` followed by `:`. List indexes are in `theme().dim`. Keys merged from `<<`
    are in `theme().muted`.
  - Values: strings `ansi2`, numbers `ansi3`, booleans `ansi5`, null `dim`. URLs are in `theme().accent`
    and underline on hover.
  - Multi-line strings: the key with `|`, `>` or `↵`, then the lines below in a block with a 2px
    `theme().border` line on the left.
  - Comment lines above an entry: dim italic rows (`# …`). A comment at the end of a line shows at the
    row's right end, truncated at 420px.
  - Aliases (`*name`) and tags (`!!str`) in `ansi6` before the value. With several YAML documents, a
    `─── document N` row starts each one.
  - The first two levels start open. After 4000 rows, a note points to Source.
- **Source**: a read-only `Editor` with the file's language (`markdown`, `yaml`, `json`) and theme syntax
  colors, at the terminal font and size.
- **Empty** (opened from the palette): "No file open" and a `Choose a file…` button, centered.
- **Missing file**: "This file no longer exists (moved or deleted?)" in `theme().blocked`. The content
  comes back by itself when the file reappears.
- Strings are in English or Spanish, following the system language.

## How it behaves

- **Live reload**: saving the file updates the pane, with no click. It watches the file's folder with
  `watchFolder`, and as a fallback it re-reads the file every 3 s while the window is visible. It
  re-renders only when the text changed. Fold state stays while it updates.
- **Folding**: click a folder row to toggle it. `Expand` opens every level, and `Collapse` leaves only the
  top level open. Both reset individual toggles.
- **Links**: in Markdown, a relative or `file://` link to a supported file opens in the same pane (`←`
  returns). Other files and URLs open with the system. In trees, clicking an `http(s)` value opens it.
- **Opening**:
  - Cmd/Ctrl-click a `.md`, `.markdown`, `.mdx`, `.yaml`, `.yml`, `.json`, `.jsonc` or `.geojson` path in
    a local terminal: splits that terminal's pane to the right. Paths from remote terminals pass to the
    usual opener.
  - Palette → **Open file viewer…**: a new tab named "Viewer" with the empty state.
  - Script: `herdr-app do pane.split --direction right --mod file-view --props '{"file":"/abs/path"}'`.
- A file of another type picked with `Open…` shows only Source.

## Built from

- `mod.json`: `place: "none"`, one `link_handlers` file rule
  `(?i)\.(md|markdown|mdx|ya?ml|json|jsonc|geojson)$`, and a `palette` entry running
  `tab.new {name: "Viewer", mod: "file-view", props: {}}`.
- `link.js`: `handleLink({link, source})`. For a local file link with a `path`, it runs
  `pane.split {direction: "right", pane: source.pane, mod: "file-view", props: {file: link.path}}` and
  returns `"handled"`; otherwise it returns `"pass"`.
- `main.js`: one `View`. Props: `{ file?: absolute path }`. A `KINDS` table maps extensions to
  `{name, language, views, parse?}`. The view handles the header, loading (`readTextFile`), watching
  (`watchFolder` loop and `cx.timer.every(3000)` gated on `window()?.visible`), history, `pickFiles`, the
  `EditorState` for Source (created in the load task, never in `render`), and the Markdown
  `TextView.markdown(...).raw_html(false).selectable(true).on_link_click(...)`.
- `tree.js`: `treeRows(doc, ui, theme)` turns parsed nodes into rows. `ui` gives `isOpen(path, depth)`,
  `toggle(path, depth, cx)` and the strings.
- `yaml.js`: a line-based YAML reader. It handles block maps and lists, `- key: v` items, flow `[]`/`{}`
  (also across lines), quoted and multi-line plain scalars, `|`/`>` block scalars with chomping and
  indent, anchors, aliases, `<<` merges, tags, `---`/`...` documents and directives. It keeps comments
  (above an entry, and at a line's end) and line numbers, and errors say the line.
- `json.js`: a JSON/JSONC reader that produces the same nodes: `//` and `/* */` comments, trailing
  commas, numbers kept as written.
- `i18n.js`: the strings in `en` and `es`. The language comes from `defaults read -g AppleLanguages`,
  then `$LC_ALL`/`$LC_MESSAGES`/`$LANG`, with English as the default.
- Nodes: `{t:"map", items:[{key, node, line, comments?, note?, merged?}]}`,
  `{t:"seq", items:[{node, line, comments?, note?}]}`, scalars `{t:"str"|"num"|"bool"|"null", v, raw, line,
  block?, tag?}`, `{t:"alias", name, node}`. Parsers return `{docs:[{node, comments?}], trailing?}`.
- Herdr functions: `props`, `readTextFile`, `watchFolder`, `pickFiles`, `exec`, `theme`, `settings`,
  `checking`, `window`, `run`. Programs: `open` for links, plus `defaults`/`sh` once to detect the
  language. No network access.
- `install.sh` copies `mod.json` first, then the `.js` files, then runs `herdr-app check`.

## Watch out

- **Install `mod.json` before `main.js`.** If Herdr sees a mod folder before its `mod.json` exists, it
  docks the mod into the shown layout with the default place. That leaves an empty column you have to
  remove from `layouts/<name>.json`.
- **Create `EditorState` outside `render`.** Created during `render`, it leaves the whole pane blank
  (no error in `herdr-app status`).
- **`raw_html(false)` on the Markdown view.** Files with `<placeholders>` (`<slug>`, `<Comp>`) otherwise
  render as an empty pane.
- **Link handlers only see terminal links.** A Files panel (the shipped `files` mod or a clone) handles its
  own row clicks. To make Cmd-click on a row open file-view, change the row's click in your clone:
  ```js
  .on_click((e, cx) => {
    if (entry.dir) return this.toggle(path, cx);
    if (e?.modifiers?.platform && !this.on && /\.(md|markdown|mdx|ya?ml|json|jsonc|geojson)$/i.test(path))
      return run("pane.split", { direction: "right", mod: "file-view", props: { file: `${this.root}/${path}` } });
    this.show(path, cx);
  })
  ```
  Shipped mods are read-only: `mod.clone {name: "files"}` first.
- A personal layout gets `file-view` in its `link_handlers` the first time the mod is seen. A shipped
  layout (`main`) keeps its own list.
- `on_link_click` replaces TextView's default URL opening, so links use `exec("open", …)`, which is macOS
  only.
- YAML follows 1.2: `yes`, `no` and `on` are strings, not booleans. PyYAML (1.1) reads them differently.
  Not supported: complex `? key` entries and keys spanning lines. Those show a parse error, and Source
  still works.
- Relative images in Markdown are not resolved. Files over 1 MiB are not read.

## Done when

- `herdr-app check mods/file-view` passes and reports that `link.js` exports `handleLink`.
- `examples/notes.md` shows headings, a list, a table and a quote rendered. Its links open
  `examples/app.yaml` and `examples/package.json` in the same pane, and `←` returns.
- `examples/app.yaml` shows as a tree: the comments, `port: 8080` with its end-of-line note, the merged
  `retries`/`backoff` in `services[0]`, the `description` block and a clickable URL.
- `examples/package.json` shows as a tree, and `Source` shows it with syntax colors.
- Appending a line to an open file shows it within ~3 s, and the `●` time changes. Breaking the syntax
  shows the banner with the line number while the tree stays. Fixing it removes the banner.
- Deleting the file shows the "no longer exists" message, and recreating it brings the content back.
- Cmd/Ctrl-click on a `.yaml` path printed in a terminal opens a viewer pane to its right.
- Palette → "Open file viewer…" opens a tab with the empty state, and `Open…` loads the chosen file.
