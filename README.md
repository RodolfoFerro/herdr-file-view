# file-view · live file viewers for Herdr

A [Herdr](https://herdr.dev) mod that opens files in a pane beside your terminal and **reloads them by
itself whenever they change on disk**. It's handy for watching a plan, a config or a report while an
agent writes it.

| Format | View | Also |
|---|---|---|
| Markdown (`.md`, `.markdown`, `.mdx`) | rendered | links to other supported files open in the same pane |
| YAML (`.yaml`, `.yml`) | collapsible tree | comments, anchors, `<<` merges, several documents |
| JSON (`.json`, `.jsonc`, `.geojson`) | collapsible tree | JSONC comments and trailing commas |

Every format also has a **Source** view with syntax colors. A file with a syntax error shows the error and
its line number, and the tree keeps the last valid version.

<p align="center"><img src="preview.png" alt="file-view showing a YAML file as a tree" width="640"></p>

## Install

```sh
git clone https://github.com/RodolfoFerro/herdr-file-view
./herdr-file-view/install.sh
```

`install.sh` copies `mods/file-view` into `~/.config/herdr-app/mods/` (or `$HERDR_APP_HOME`) and runs
`herdr-app check`. Run it again to update.

## Use

- **Cmd/Ctrl-click** a supported path in a terminal: it opens in a pane to the right.
- **Command palette → "Open file viewer…"** opens an empty viewer with an `Open…` button.
- **From a script:**
  ```sh
  herdr-app do pane.split --direction right --mod file-view --props '{"file":"/abs/path/config.yaml"}'
  ```

In trees, click a row to fold or unfold it. **Expand** and **Collapse** act on everything, folded rows show
a one-line summary (`{ name: forecast, retries: 3, … }`), and URLs open on click.

Try it with the files in [`examples/`](examples): open one, edit it, save.

The interface follows the system language: English or Spanish.

## Notes

- Cmd-click in the **Files panel** doesn't go through link handlers. See *Watch out* in
  [RECIPE.md](RECIPE.md) for a small change to a cloned `files` mod that adds it.
- Local files only, up to 1 MiB; trees show at most 4000 rows (Source shows everything).
- The YAML and JSON readers are small ones written for viewing, with no dependencies. They follow
  YAML 1.2 (`yes` and `on` stay strings). Rare YAML features (complex `?` keys, multi-line flow keys)
  show a parse error. Use Source for those.
- External links use macOS `open`. It reads only the files it shows. No network access.

[RECIPE.md](RECIPE.md) is the full brief for rebuilding the mod from scratch, in Herdr's sharing format.

## License

MIT
