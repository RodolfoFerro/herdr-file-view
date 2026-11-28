# md-view · a live Markdown viewer for Herdr

A [Herdr](https://herdr.dev) mod that shows a Markdown file rendered in a pane and **reloads it by
itself whenever the file changes on disk**. It's handy for watching a plan, a spec or a report while an
agent writes it.

![md-view](preview.png)

## Install

Copy the mod folder into your Herdr home:

```sh
git clone https://github.com/<you>/herdr-md-view
cp -R herdr-md-view/mods/md-view ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/md-view
```

Or ask your agent: *"add the Herdr mod at github.com/&lt;you&gt;/herdr-md-view"*. Herdr's agent
instructions know how to install shared mods.

## Use

- **Cmd/Ctrl-click** a `.md` path in a terminal to open it rendered in a pane to the right.
- **Command palette → "Open Markdown…"** opens an empty viewer with an `Open…` button.
- **From a script:**
  ```sh
  herdr-app do pane.split --direction right --mod md-view --props '{"file":"/abs/path/notes.md"}'
  ```

Links to other `.md` files open in the same pane (`←` goes back). Other links open with the system.

## Notes

- Cmd-click in the **Files panel** doesn't go through link handlers. See *Watch out* in
  [RECIPE.md](RECIPE.md) for a small change to a cloned `files` mod that adds it.
- Local files only, up to 1 MiB. External links use macOS `open`.
- Reads only the file shown. No network access.

[RECIPE.md](RECIPE.md) is the full brief for rebuilding the mod from scratch, in Herdr's sharing format.

## License

MIT
