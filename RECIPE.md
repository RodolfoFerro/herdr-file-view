# md-view

A pane that shows a Markdown file rendered (headings, lists, tables, code, links) and reloads it by
itself within a few seconds whenever the file changes on disk, for example while an agent is writing
it. Cmd/Ctrl-click a `.md` path in a terminal and it opens beside that terminal.

![md-view](preview.png)

## What you see

- **Header**, 30px high, across the top of the pane: `theme().chrome` background, a 1px
  `theme().border` line under it, 12px text.
  - `←` (only after following a link to another Markdown file): goes back to the previous file.
  - The file name (bold, `theme().foreground`, truncated).
  - `● HH:MM:SS` in `theme().dim`: when the shown content last changed.
  - `Open…`: picks another file with the system file picker.
- **Body**: the rendered Markdown on `theme().surface`, 14px text, 20px side and 14px top/bottom
  padding, scrolling vertically with a scrollbar. The text can be selected and copied.
- **Without a file** (opened from the palette): "No file open" and a `Choose a .md file…` button,
  centered.
- **Missing file**: "This file no longer exists (moved or deleted?)" in `theme().blocked`. It comes
  back on its own if the file reappears.

All colors come from `theme()`, so it follows light and dark themes.

## How it behaves

- **Live reload**: saving the file updates the pane, with no click. The pane watches the file's folder
  with `watchFolder`, and as a fallback it re-reads the file every 3 s while the window is visible. It
  re-renders only when the text actually changed, and the `●` time updates then.
- **Links inside the document**: a relative or `file://` link to `.md`, `.markdown` or `.mdx` opens in
  the same pane (`←` returns). Any other URL or file opens with the system (`open`). `#anchor` links do
  nothing.
- **Opening it**:
  - Cmd/Ctrl-click a `.md`, `.markdown` or `.mdx` path in a local terminal: splits that terminal's
    pane to the right with the viewer. Paths from remote terminals pass to the usual opener.
  - Command palette → **Open Markdown…**: a new tab with an empty viewer.
  - From a script:
    `herdr-app do pane.split --direction right --mod md-view --props '{"file":"/abs/path.md"}'`
- Close it like any pane.

## Built from

- `mods/md-view/mod.json`: `place: "none"` (it only appears where opened), `link_handlers` with one
  file rule `(?i)\.(md|markdown|mdx)$`, and a `palette` entry running
  `tab.new {name: "Markdown", mod: "md-view", props: {}}`.
- `mods/md-view/link.js`: `handleLink({link, source})`. For a local file link with a `path`, it runs
  `pane.split {direction: "right", pane: source.pane, mod: "md-view", props: {file: link.path}}` and
  returns `"handled"`; otherwise it returns `"pass"`.
- `mods/md-view/main.js`: one `View`. Props: `{ file?: absolute path }`.
  - `readTextFile(file)` (local, up to 1 MiB) → `TextView.markdown(id, text).selectable(true)
    .on_link_click(...)` inside a `div().overflow_y_scrollbar()`.
  - `watchFolder(dirname(file))` in a `cx.spawn` loop. It reloads when a batch contains the file or the
    folder itself, and `cancel()` runs on switching files and in `close()`.
  - `cx.timer.every(3000, …)`, gated on `window()?.visible`, re-reads the file as a fallback.
  - `pickFiles` for `Open…`; `exec("open", [target])` for external links.
  - Herdr functions: `props`, `readTextFile`, `watchFolder`, `pickFiles`, `exec`, `theme`, `checking`,
    `window`, `run`.
- Programs: `open` (macOS) for links that leave the viewer. No network access. It reads only the file
  shown and files reached from its links.

## Watch out

- **Link handlers only see terminal links.** A Files panel (the shipped `files` mod or a clone of it)
  handles its own row clicks and never asks link handlers. To make Cmd-click on a `.md` row open
  md-view, change the row's click in your clone of `files`:
  ```js
  .on_click((e, cx) => {
    if (entry.dir) return this.toggle(path, cx);
    if (e?.modifiers?.platform && !this.on && /\.(md|markdown|mdx)$/i.test(path))
      return run("pane.split", { direction: "right", mod: "md-view", props: { file: `${this.root}/${path}` } });
    this.show(path, cx);
  })
  ```
  Shipped mods are read-only: `mod.clone {name: "files"}` first.
- The first time a mod with link rules is installed, Herdr adds it to the shown personal layout's
  `link_handlers`. A shipped layout (`main`) keeps its own list. If Cmd-click still opens an editor,
  check that the layout's `link_handlers` lists `md-view`.
- Setting `on_link_click` replaces TextView's default URL opening. External links need the explicit
  `exec("open", …)`, which is macOS only (use `xdg-open` / `start` elsewhere).
- Images with relative paths are not resolved; a remote image URL is up to TextView.
- `readTextFile` reads at most 1 MiB, and only on this computer.
- Each reload keeps the same `TextView` id per file, so the scroll position stays put while it updates.

## Done when

- `herdr-app check mods/md-view` passes, and the check reports that `link.js` exports `handleLink`.
- Opening a pane with `props: {file}` on a Markdown file shows headings, a list, a table and inline
  code rendered, not as source.
- Appending a line to that file from a shell shows it in the pane within ~3 s, and the `●` time changes.
- Deleting the file shows the "no longer exists" message; recreating it brings the content back.
- Clicking a relative link to another `.md` opens it in the same pane, and `←` returns.
- Cmd/Ctrl-click on a `.md` path printed in a terminal opens a viewer pane to its right.
- Palette → "Open Markdown…" opens a tab with the empty state, and `Open…` loads the chosen file.
