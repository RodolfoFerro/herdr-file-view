// file-view: shows Markdown rendered and YAML/JSON as a collapsible tree, and reloads whenever the
// file changes on disk. Open it with Cmd/Ctrl-click on a path in a terminal, from the palette
// ("Open file viewer…"), or with
//   herdr-app do pane.split --direction right --mod file-view --props '{"file":"/path/to/file.yaml"}'
//
// Adding a format: an entry in KINDS with its extensions, the editor language for Source, and either
// `parse` (text → nodes, shown by tree.js) or a view of its own in `body()`.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { props, readTextFile, watchFolder, pickFiles, exec, theme, settings, checking, window } from "herdr";
import { parseYaml } from "./yaml.js";
import { parseJson } from "./json.js";
import { treeRows } from "./tree.js";
import { strings, detectLang } from "./i18n.js";

const KINDS = {
  markdown: { name: "Markdown", re: /\.(md|markdown|mdx)$/i, language: "markdown", views: ["render", "source"] },
  yaml: { name: "YAML", re: /\.ya?ml$/i, language: "yaml", views: ["tree", "source"], parse: parseYaml },
  json: { name: "JSON", re: /\.(json|jsonc|geojson)$/i, language: "json", views: ["tree", "source"], parse: parseJson },
};
const kindOf = (path) => Object.values(KINDS).find((k) => k.re.test(path)) ?? null;

const OPEN_DEPTH = 2; // trees start with their first two levels open
const dirname = (p) => p.slice(0, p.lastIndexOf("/")) || "/";
const basename = (p) => p.slice(p.lastIndexOf("/") + 1);
const hhmmss = (d) => d.toTimeString().slice(0, 8);

function resolve(base, rel) {
  const out = [];
  for (const s of (rel.startsWith("/") ? rel : `${base}/${rel}`).split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") out.pop(); else out.push(s);
  }
  return "/" + out.join("/");
}

export default class FileView extends View {
  init(_props, cx) {
    this.s = strings("en");
    this.history = [];
    if (!checking()) cx.spawn(async (cx) => { this.s = strings(await detectLang(exec)); cx.notify(); });
    this.open(props()?.file ?? null, cx, false);
    // Fallback in case the watch fails or is reclaimed: check every 3 s, only while the window is visible.
    cx.timer.every(3000, (cx) => { if (this.file && window()?.visible !== false) this.load(cx); });
  }

  open(file, cx, push = true) {
    if (push && this.file) this.history.push(this.file);
    this.file = file;
    this.kind = file ? kindOf(file) : null;
    this.mode = this.kind?.views[0] ?? "source";
    this.text = null;
    this.doc = null;
    this.parseError = null;
    this.error = null;
    this.updated = null;
    this.folds = new Map();
    this.openDepth = OPEN_DEPTH;
    this.source?.release();
    this.source = null;
    this.watch?.cancel();
    this.watch = null;
    if (!file) { cx.notify(); return; }
    this.load(cx);
    if (!checking()) this.startWatch(file, cx);
  }

  load(cx) {
    const file = this.file;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(file);
        if (file !== this.file) return;
        if (text === null) { this.error = this.s.missing; cx.notify(); return; }
        if (text === this.text && !this.error) return;
        this.text = text;
        this.error = null;
        this.updated = new Date();
        if (this.kind?.parse) {
          try { this.doc = this.kind.parse(text); this.parseError = null; }
          catch (e) { this.parseError = e?.message ?? String(e); } // keep the last valid tree
        }
        this.source?.release();
        const t = theme();
        this.source = EditorState.new({
          language: this.kind?.language ?? (file.includes(".") ? file.split(".").pop() : "txt"),
          readonly: true, value: text, font_family: settings().font_family,
          syntax: { keyword: t.ansi4, string: t.ansi2, comment: t.dim, number: t.ansi3, constant: t.ansi5, type: t.ansi6, function: t.ansi4,
            heading: t.ansi4, strong: t.foreground, emphasis: t.muted, code: t.ansi2, quote: t.dim, list: t.ansi3, link: t.accent },
        });
        cx.notify();
      } catch (e) {
        if (file === this.file) { this.error = this.s.cantRead + (e?.message ?? e); cx.notify(); }
      }
    });
  }

  startWatch(file, cx) {
    const dir = dirname(file);
    cx.spawn(async (cx) => {
      try {
        while (this.file === file) {
          this.watch = watchFolder(dir);
          const paths = await this.watch;
          if (this.file !== file) return;
          if (paths.some((p) => p === file || p === dir)) this.load(cx); // a batch with the folder means "refresh all"
        }
      } catch { /* the timer fallback keeps it fresh */ }
    });
  }

  async pick(cx) {
    const files = await pickFiles({ prompt: this.s.open.replace("…", "") });
    if (files?.[0]) this.open(files[0], cx);
  }

  // Markdown links: supported files open here (← returns); anything else opens with the system.
  onLink(url, cx) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith("file:")) { exec("open", [url]); return; }
    let path = decodeURIComponent(url.replace(/^file:\/\//, "")).replace(/#.*$/, "");
    if (!path) return;
    path = resolve(dirname(this.file), path);
    if (kindOf(path)) this.open(path, cx); else exec("open", [path]);
  }

  // Tree state for tree.js.
  isOpen(path, depth) { return this.folds.get(path) ?? depth < this.openDepth; }
  toggle(path, depth, cx) { this.folds.set(path, !this.isOpen(path, depth)); cx.notify(); }
  foldAll(depth, cx) { this.openDepth = depth; this.folds = new Map(); cx.notify(); }

  button(id, label, t, onClick, active = false) {
    return div().id(id).px(8).py(2).rounded(6).cursor_pointer()
      .text_color(active ? t.foreground : t.muted).when(active, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  header(t) {
    const s = this.s, kind = this.kind;
    return h_flex().h(30).flex_none().px(10).gap(4).items_center().border_b(1).border_color(t.border).bg(t.chrome).text_size(12)
      .when(this.history.length > 0, (el) => el.child(this.button("fv-back", "←", t, (cx) => this.open(this.history.pop(), cx, false))))
      .child(div().flex_1().truncate().font_semibold().text_color(t.foreground).child(this.file ? basename(this.file) : "Viewer"))
      .when(!!this.updated, (el) => el.child(div().pr(4).text_color(t.dim).child(`● ${hhmmss(this.updated)}`)))
      .when(this.mode === "tree" && !!this.doc, (el) => el
        .child(this.button("fv-expand", s.expand, t, (cx) => this.foldAll(99, cx)))
        .child(this.button("fv-collapse", s.collapse, t, (cx) => this.foldAll(1, cx))))
      .when(!!kind && !!this.file, (el) => el.children(kind.views.map((v) =>
        this.button(`fv-mode-${v}`, s[v], t, (cx) => { this.mode = v; cx.notify(); }, this.mode === v))))
      .child(this.button("fv-pick", s.open, t, (cx) => cx.spawn((cx) => this.pick(cx))));
  }

  body(t) {
    const s = this.s;
    if (!this.file) {
      return v_flex().flex_1().items_center().justify_center().gap(8).text_color(t.muted)
        .child(s.noFile)
        .child(this.button("fv-pick-empty", s.choose, t, (cx) => cx.spawn((cx) => this.pick(cx))));
    }
    if (this.error) return div().p(16).text_color(t.blocked).child(this.error);
    if (this.text === null) return div().p(16).text_color(t.dim).child(s.loading);
    if (this.mode === "render") {
      return div().id("fv-scroll").flex_1().min_h(0).overflow_y_scrollbar().px(20).py(14)
        .child(TextView.markdown(`fv-md-${this.file}`, this.text).raw_html(false).selectable(true).on_link_click((url, cx) => this.onLink(url, cx)));
    }
    if (this.mode === "tree" && this.doc) {
      return div().id("fv-scroll").flex_1().min_h(0).overflow_y_scrollbar().px(10).py(10)
        .font_family(settings().font_family).text_size(13)
        .child(v_flex().children(treeRows(this.doc, this, t)));
    }
    if (!this.source) return div().p(16).text_color(t.dim).child(s.loading);
    return Editor.new(this.source).font_family(settings().font_family).text_size(settings().font_size ?? 13).flex_1().min_h(0);
  }

  render(_cx) {
    const t = theme();
    const banner = this.parseError
      ? div().flex_none().px(12).py(6).bg(t.raised).border_b(1).border_color(t.border).text_size(12).text_color(t.blocked)
          .child(this.s.invalid(this.kind.name) + this.parseError + (this.doc ? this.s.lastValid : ""))
      : null;
    return v_flex().size_full().bg(t.surface).text_color(t.foreground).text_size(14)
      .child(this.header(t)).when(!!banner, (el) => el.child(banner)).child(this.body(t));
  }

  close() { this.watch?.cancel(); this.source?.release(); }
}
