// The collapsible tree shared by YAML and JSON (nodes from yaml.js / json.js).
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec } from "herdr";

export const MAX_ROWS = 4000;
const deref = (n) => (n.t === "alias" ? n.node : n);
const isBox = (n) => n.t === "map" || n.t === "seq";
const isUrl = (s) => /^https?:\/\/\S+$/.test(s);
const clip = (s, room) => (s.length > room ? s.slice(0, room - 1) + "…" : s);
const scalarText = (n) => (n.t === "null" ? (n.raw || "null") : n.t === "str" ? String(n.v) : n.raw);

// One line with the gist of a folded node: "{ id: hook, engine: manim, … }".
function summary(n, room = 60) {
  n = deref(n);
  if (n.t === "seq") {
    if (!n.items.length) return "[ ]";
    const parts = n.items.slice(0, 4).map((x) => (isBox(deref(x.node)) ? "…" : scalarText(deref(x.node))));
    return clip(`[ ${parts.join(", ")}${n.items.length > 4 ? ", …" : ""} ]`, room);
  }
  if (n.t === "map") {
    if (!n.items.length) return "{ }";
    const parts = [];
    for (const it of n.items) {
      const v = deref(it.node);
      if (!isBox(v)) parts.push(`${it.key}: ${scalarText(v).split("\n")[0]}`);
      if (parts.join(", ").length > room) break;
    }
    return clip(`{ ${parts.join(", ")}${parts.length < n.items.length ? ", …" : ""} }`, room);
  }
  return scalarText(n);
}

// `ui`: { isOpen(path, depth), toggle(path, depth, cx), s (strings) }.
export function treeRows(doc, ui, t) {
  const out = [];
  let limited = false;
  const full = () => {
    if (out.length < MAX_ROWS) return false;
    if (!limited) { limited = true; out.push(div().id("limit").pt(8).text_color(t.dim).child(ui.s.limit(MAX_ROWS))); }
    return true;
  };

  const comments = (list, depth, path) => {
    if (!list?.length || full()) return;
    out.push(v_flex().id(`c-${path}`).pl(20 + depth * 16).pr(8).text_color(t.dim).italic()
      .children(list.map((c, k) => div().id(`c-${path}-${k}`).child(c ? `# ${c}` : " "))));
  };

  const labelEl = (label) => label.kind === "idx"
    ? div().flex_none().text_color(t.dim).child(label.text)
    : div().flex_none().text_color(label.merged ? t.muted : t.ansi4).child(`${label.text}:`);

  const extras = (raw) => {
    const bits = [];
    if (raw.t === "alias") bits.push(div().flex_none().text_color(t.ansi6).child(`*${raw.name}`));
    if (raw.tag) bits.push(div().flex_none().text_color(t.ansi6).child(raw.tag));
    return bits;
  };
  const noteEl = (note) => div().flex_none().max_w(420).truncate().text_color(t.dim).italic().child(`# ${note}`);

  const boxRow = (n, raw, path, depth, label, open, note) =>
    h_flex().id(`r-${path}`).pl(4 + depth * 16).pr(8).py(1).gap(6).items_center().rounded(4)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => ui.toggle(path, depth, cx))
      .child(div().w(12).flex_none().text_color(t.dim).child(open ? "▾" : "▸"))
      .when(!!label, (el) => el.child(labelEl(label)))
      .child(div().flex_none().text_color(t.dim).child(n.t === "seq" ? `[${n.items.length}]` : `{${n.items.length}}`))
      .children(extras(raw))
      .when(!open, (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(summary(n))))
      .when(open, (el) => el.child(div().flex_1()))
      .when(!!note, (el) => el.child(noteEl(note)));

  const scalarRow = (n, raw, path, depth, label, note) => {
    const color = { str: t.ansi2, num: t.ansi3, bool: t.ansi5, null: t.dim }[n.t] ?? t.foreground;
    const text = scalarText(n);
    const head = h_flex().id(`r-${path}`).pl(4 + depth * 16).pr(8).py(1).gap(6).items_start()
      .child(div().w(12).flex_none())
      .when(!!label, (el) => el.child(labelEl(label)))
      .children(extras(raw));
    if (n.t === "str" && (text.includes("\n") || n.block)) {
      head.child(div().flex_none().text_color(t.dim).child(n.block ?? "↵"));
      if (note) head.child(div().flex_1()).child(noteEl(note));
      const lines = text.replace(/\n$/, "").split("\n");
      return v_flex().id(`m-${path}`).child(head)
        .child(v_flex().ml(4 + depth * 16 + 18).mr(8).mb(2).pl(10).border_l(2).border_color(t.border).text_color(color)
          .children(lines.map((l, k) => div().id(`m-${path}-${k}`).whitespace_normal().child(l || " "))));
    }
    const url = isUrl(text);
    const value = div().flex_1().min_w(0).whitespace_normal().text_color(url ? t.accent : color)
      .child(n.t === "str" && text === "" ? '""' : text);
    if (url) value.id(`u-${path}`).cursor_pointer().hover((s) => s.underline()).on_click(() => exec("open", [text]));
    return head.child(value).when(!!note, (el) => el.child(noteEl(note)));
  };

  const walk = (n, raw, path, depth) => {
    if (!isBox(n)) { if (depth === 0 && !full()) out.push(scalarRow(n, raw, path, 0, null)); return; }
    n.items.forEach((it, k) => {
      if (full()) return;
      const label = n.t === "map" ? { text: it.key, kind: "key", merged: it.merged } : { text: String(k), kind: "idx" };
      const childPath = `${path}/${n.t === "map" ? it.key : k}`;
      comments(it.comments, depth, childPath);
      const v = deref(it.node);
      if (isBox(v)) {
        const open = ui.isOpen(childPath, depth);
        out.push(boxRow(v, it.node, childPath, depth, label, open, it.note));
        if (open) walk(v, it.node, childPath, depth + 1);
      } else {
        out.push(scalarRow(v, it.node, childPath, depth, label, it.note));
      }
    });
  };

  const docs = doc.docs;
  docs.forEach((d, k) => {
    if (docs.length > 1) out.push(h_flex().id(`doc-${k}`).pt(k ? 10 : 0).pb(2).text_color(t.dim).child(`─── ${ui.s.document(k + 1)}`));
    comments(d.comments, 0, `d${k}`);
    walk(deref(d.node), d.node, `d${k}`, 0);
  });
  comments(doc.trailing, 0, "end");
  return out;
}
