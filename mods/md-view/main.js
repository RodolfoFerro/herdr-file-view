// md-view: renders a Markdown file and reloads it whenever it changes on disk.
// Open it with Cmd/Ctrl-click on a .md path in a terminal, from the palette ("Open Markdown…"), or with
//   herdr-app do pane.split --direction right --mod md-view --props '{"file":"/path/to/file.md"}'
import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { props, readTextFile, watchFolder, pickFiles, exec, theme, checking, window } from "herdr";

const dirname = (p) => p.slice(0, p.lastIndexOf("/")) || "/";
const basename = (p) => p.slice(p.lastIndexOf("/") + 1);
const hhmmss = (d) => d.toTimeString().slice(0, 8);

function resolve(base, rel) {
  const parts = (rel.startsWith("/") ? rel : `${base}/${rel}`).split("/");
  const out = [];
  for (const s of parts) {
    if (s === "" || s === ".") continue;
    if (s === "..") out.pop(); else out.push(s);
  }
  return "/" + out.join("/");
}

export default class MdView extends View {
  init(_props, cx) {
    this.history = [];
    this.text = null;
    this.error = null;
    this.updated = null;
    this.open(props()?.file ?? null, cx, false);
    // Fallback in case the watch fails or is reclaimed: check every 3 s, only while the window is visible.
    cx.timer.every(3000, (cx) => { if (this.file && window()?.visible !== false) this.load(cx); });
  }

  open(file, cx, push = true) {
    if (push && this.file) this.history.push(this.file);
    this.file = file;
    this.text = null;
    this.error = null;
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
        if (text === null) { this.error = "This file no longer exists (moved or deleted?)"; cx.notify(); return; }
        if (text !== this.text || this.error) {
          this.text = text;
          this.error = null;
          this.updated = new Date();
          cx.notify();
        }
      } catch (e) {
        if (file === this.file) { this.error = `Cannot read it: ${e?.message ?? e}`; cx.notify(); }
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
          // A batch containing the root folder means "refresh everything".
          if (paths.some((p) => p === file || p === dir)) this.load(cx);
        }
      } catch { /* the timer fallback keeps it fresh */ }
    });
  }

  onLink(url, cx) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith("file:")) { exec("open", [url]); return; }
    let path = decodeURIComponent(url.replace(/^file:\/\//, "")).replace(/#.*$/, "");
    if (!path) return; // an anchor within this document
    path = resolve(dirname(this.file), path);
    if (/\.(md|markdown|mdx)$/i.test(path)) this.open(path, cx);
    else exec("open", [path]);
  }

  async pick(cx) {
    const files = await pickFiles({ prompt: "Open" });
    if (files?.[0]) this.open(files[0], cx);
  }

  button(id, label, t, onClick) {
    return div().id(id).px(8).py(2).rounded(6).cursor_pointer().text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  render(_cx) {
    const t = theme();
    const header = h_flex().h(30).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border).bg(t.chrome).text_size(12)
      .when(this.history.length > 0, (el) => el.child(this.button("md-back", "←", t, (cx) => this.open(this.history.pop(), cx, false))))
      .child(div().flex_1().truncate().font_semibold().text_color(t.foreground).child(this.file ? basename(this.file) : "Markdown"))
      .when(!!this.updated, (el) => el.child(div().text_color(t.dim).child(`● ${hhmmss(this.updated)}`)))
      .child(this.button("md-pick", "Open…", t, (cx) => cx.spawn((cx) => this.pick(cx))));

    let body;
    if (!this.file) {
      body = v_flex().flex_1().items_center().justify_center().gap(8).text_color(t.muted)
        .child("No file open")
        .child(this.button("md-pick-empty", "Choose a .md file…", t, (cx) => cx.spawn((cx) => this.pick(cx))));
    } else if (this.error) {
      body = div().p(16).text_color(t.blocked).child(this.error);
    } else if (this.text === null) {
      body = div().p(16).text_color(t.dim).child("Loading…");
    } else {
      body = div().id("md-scroll").flex_1().min_h(0).overflow_y_scrollbar().px(20).py(14)
        .child(TextView.markdown(`md-${this.file}`, this.text).selectable(true)
          .on_link_click((url, cx) => this.onLink(url, cx)));
    }

    return v_flex().size_full().bg(t.surface).text_color(t.foreground).text_size(14).child(header).child(body);
  }

  close() { this.watch?.cancel(); }
}
