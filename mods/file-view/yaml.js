// A small YAML reader for viewing, not a full YAML 1.2 implementation.
// It keeps what a viewer needs: key order, comments and line numbers.
//
// Covers: block maps and sequences, "- key: v" items, flow [..] and {..} (also across lines),
// single/double quoted and multi-line plain scalars, block scalars (| > with - + and indent),
// anchors, aliases, << merges, tags (shown, value kept), several documents (---, ...).
//
// Nodes:
//   { t: "map", items: [{ key, node, line, comments, note }] }
//   { t: "seq", items: [{ node, line, comments, note }] }
//   { t: "str" | "num" | "bool" | "null", v, raw, line, block?: "|" | ">", tag? }
//   { t: "alias", name, node }

export class YamlError extends Error {
  constructor(message, line) {
    super(line ? `${message} (line ${line})` : message);
    this.line = line;
  }
}

const SKIP = /^\s*(#.*)?$/;
const indentOf = (s) => s.match(/^ */)[0].length;

// Splits "text  # comment" outside quotes and brackets → [text, comment|null].
function splitComment(s) {
  let q = null;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (q) {
      if (q === '"' && c === "\\") k++;
      else if (c === q) q = null;
    } else if ((c === '"' || c === "'") && (k === 0 || /[\s\[{,:]/.test(s[k - 1]))) q = c;
    else if (c === "#" && (k === 0 || /\s/.test(s[k - 1]))) return [s.slice(0, k).trimEnd(), s.slice(k + 1).trim()];
  }
  return [s.trimEnd(), null];
}

// Where "key: value" splits, or -1 when the line is not a mapping entry.
function mapColon(t) {
  if (t.startsWith("- ") || t === "-" || t.startsWith("[") || t.startsWith("{")) return -1;
  if (t[0] === '"' || t[0] === "'") {
    const q = t[0];
    let k = 1;
    for (; k < t.length; k++) {
      if (q === '"' && t[k] === "\\") { k++; continue; }
      if (t[k] === q) { if (q === "'" && t[k + 1] === "'") { k++; continue; } break; }
    }
    return t[k + 1] === ":" && (k + 2 === t.length || t[k + 2] === " ") ? k + 1 : -1;
  }
  if (t.startsWith("? ")) return -1;
  for (let k = 0; k < t.length; k++) {
    if (t[k] === ":" && (k + 1 === t.length || t[k + 1] === " ")) return k;
    if (t[k] === "#" && k > 0 && t[k - 1] === " ") return -1;
  }
  return -1;
}

function unquote(t, line) {
  const q = t[0];
  if (t[t.length - 1] !== q || t.length < 2) throw new YamlError("Unclosed quote", line);
  const body = t.slice(1, -1);
  if (q === "'") return body.replace(/''/g, "'");
  return body.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (_m, e) => {
    if (e[0] === "u" || e[0] === "x") return String.fromCharCode(parseInt(e.slice(1), 16));
    return { n: "\n", t: "\t", r: "\r", "0": "\0", '"': '"', "\\": "\\", "/": "/", " ": " ", e: "\x1b", b: "\b", N: "\u0085", _: " " }[e] ?? e;
  });
}

// A plain scalar's type, as YAML 1.2's core schema reads it.
function plain(t, line) {
  if (/^(null|Null|NULL|~)?$/.test(t)) return { t: "null", v: null, raw: t || "null", line };
  if (/^(true|True|TRUE|false|False|FALSE)$/.test(t)) return { t: "bool", v: /^t/i.test(t), raw: t, line };
  if (/^[-+]?(0|[1-9][0-9_]*)$/.test(t) || /^0x[0-9a-fA-F]+$/.test(t) || /^0o[0-7]+$/.test(t)
    || /^[-+]?(\.[0-9]+|[0-9][0-9_]*(\.[0-9_]*)?)([eE][-+]?[0-9]+)?$/.test(t) || /^[-+]?\.(inf|Inf|INF)$/.test(t) || /^\.(nan|NaN|NAN)$/.test(t))
    return { t: "num", v: t, raw: t, line };
  return { t: "str", v: t, raw: t, line };
}

export function parseYaml(text) {
  const L = text.replace(/\r\n?/g, "\n").replace(/^﻿/, "").split("\n");
  let i = 0;
  let comments = [];
  const anchors = new Map();

  // The next line with content, collecting the comment lines passed on the way.
  function peek() {
    while (i < L.length && SKIP.test(L[i])) {
      const m = L[i].match(/^\s*#\s?(.*)$/);
      if (m) comments.push(m[1]);
      else if (comments.length) comments.push(""); // a blank line separates comment groups
      i++;
    }
    while (comments.length && comments[comments.length - 1] === "") comments.pop();
    return i < L.length ? L[i] : null;
  }
  const takeComments = () => { const c = comments.filter((x, k) => x || k); comments = []; return c.length ? c : undefined; };
  const isDocMark = (s) => /^(---|\.\.\.)(\s|$)/.test(s);

  // Strips &anchor and !tag in front of a value.
  function props(t) {
    let anchor = null, tag = null, m;
    while ((m = t.match(/^(&[^\s,\[\]{}]+|![^\s]*)(\s+|$)/))) {
      if (m[1][0] === "&") anchor = m[1].slice(1); else tag = m[1];
      t = t.slice(m[0].length);
    }
    return { t, anchor, tag };
  }

  function setAnchor(anchor, node) { if (anchor) anchors.set(anchor, node); return node; }

  function alias(t, line) {
    const name = t.slice(1).trim();
    if (!anchors.has(name)) throw new YamlError(`Unknown alias *${name}`, line);
    return { t: "alias", name, node: anchors.get(name), line };
  }

  // A value written after "key:" or "- " on line `line`, inside a block at `indent`.
  function inlineValue(rest, indent, line) {
    const p = props(rest);
    let t = p.t, node;
    if (t === "") {
      const next = peek();
      const d = next === null ? -1 : indentOf(next);
      const tn = next === null ? "" : next.slice(d);
      if (next !== null && !isDocMark(next) && (d > indent || (d === indent && (tn.startsWith("- ") || tn === "-")))) node = block(d);
      else node = { t: "null", v: null, raw: "", line };
    } else if (t[0] === "*") {
      node = alias(t, line);
    } else if (t[0] === "|" || t[0] === ">") {
      node = blockScalar(t, indent, line);
    } else if (t[0] === "[" || t[0] === "{") {
      let src = t;
      while (!balanced(src)) {
        if (i >= L.length) throw new YamlError("Unclosed flow collection", line);
        src += " " + splitComment(L[i++].trim())[0];
      }
      node = flow(src, line);
    } else if ((t[0] === '"' || t[0] === "'") && !closed(t)) {
      let src = t;
      while (!closed(src)) {
        if (i >= L.length) throw new YamlError("Unclosed quote", line);
        const s = L[i++].trim();
        src += s === "" ? "\n" : (src.endsWith("\n") ? "" : " ") + s;
      }
      node = { t: "str", v: unquote(src, line), raw: src, line };
    } else if (t[0] === '"' || t[0] === "'") {
      node = { t: "str", v: unquote(t, line), raw: t, line };
    } else {
      // Plain scalar, maybe continued on more-indented lines.
      let v = t;
      for (;;) {
        const save = i, savedComments = comments.slice();
        const next = peek();
        if (next === null || indentOf(next) <= indent || isDocMark(next)) { i = save; comments = savedComments; break; }
        const s = splitComment(next.trim())[0];
        if (mapColon(s) >= 0 && indentOf(next) > indent) throw new YamlError("Unexpected mapping (check indentation)", i + 1);
        v += " " + s;
        i++;
      }
      node = plain(v, line);
    }
    if (p.tag) node = { ...node, tag: p.tag };
    return setAnchor(p.anchor, node);
  }

  function closed(t) {
    const q = t[0];
    for (let k = 1; k < t.length; k++) {
      if (q === '"' && t[k] === "\\") { k++; continue; }
      if (t[k] === q) { if (q === "'" && t[k + 1] === "'") { k++; continue; } return k === t.length - 1 || /^\s*(#.*)?$/.test(t.slice(k + 1)); }
    }
    return false;
  }

  function balanced(s) {
    let depth = 0, q = null;
    for (let k = 0; k < s.length; k++) {
      const c = s[k];
      if (q) { if (q === '"' && c === "\\") k++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'") q = c;
      else if (c === "[" || c === "{") depth++;
      else if (c === "]" || c === "}") depth--;
    }
    return depth <= 0;
  }

  function blockScalar(head, indent, line) {
    const m = head.match(/^([|>])([-+]?)([1-9]?)([-+]?)\s*$/);
    if (!m) throw new YamlError(`Bad block scalar header "${head}"`, line);
    const style = m[1], chomp = m[2] || m[4], explicit = m[3] ? indent + Number(m[3]) : null;
    const lines = [];
    let blockIndent = explicit;
    while (i < L.length) {
      const s = L[i];
      if (s.trim() === "") { lines.push(""); i++; continue; }
      const d = indentOf(s);
      if (blockIndent === null) { if (d <= indent) break; blockIndent = d; }
      if (d < blockIndent) break;
      lines.push(s.slice(blockIndent));
      i++;
    }
    let trailing = 0;
    while (lines.length && lines[lines.length - 1] === "") { lines.pop(); trailing++; }
    let v;
    if (style === "|") v = lines.join("\n");
    else {
      v = "";
      for (let k = 0; k < lines.length; k++) {
        const s = lines[k], prev = lines[k - 1];
        if (k === 0) v = s;
        else if (s === "") v += "\n";
        else if (prev === "" || /^\s/.test(s) || /^\s/.test(prev)) v += (prev === "" ? "" : "\n") + s;
        else v += " " + s;
      }
    }
    if (chomp === "+") v += "\n".repeat(trailing + (lines.length ? 1 : 0));
    else if (chomp !== "-" && lines.length) v += "\n";
    return { t: "str", v, raw: head, line, block: style };
  }

  // Flow collections: [a, b], {k: v}, nested.
  function flow(src, line) {
    let k = 0;
    const ws = () => { while (k < src.length && /\s/.test(src[k])) k++; };
    function value() {
      ws();
      const c = src[k];
      if (c === "[") {
        k++; const items = [];
        for (;;) {
          ws();
          if (src[k] === "]") { k++; break; }
          items.push({ node: value(), line });
          ws();
          if (src[k] === ",") k++;
          else if (src[k] !== "]") throw new YamlError("Expected , or ] in flow sequence", line);
        }
        return { t: "seq", items, line, flow: true };
      }
      if (c === "{") {
        k++; const items = [];
        for (;;) {
          ws();
          if (src[k] === "}") { k++; break; }
          const key = scalar(true);
          ws();
          let node = { t: "null", v: null, raw: "", line };
          if (src[k] === ":") { k++; node = value(); }
          items.push({ key: key.v === null ? "" : String(key.v), node, line });
          ws();
          if (src[k] === ",") k++;
          else if (src[k] !== "}") throw new YamlError("Expected , or } in flow mapping", line);
        }
        return { t: "map", items, line, flow: true };
      }
      return scalar(false);
    }
    function scalar(isKey) {
      ws();
      const c = src[k];
      if (c === '"' || c === "'") {
        let j = k + 1;
        for (; j < src.length; j++) {
          if (c === '"' && src[j] === "\\") { j++; continue; }
          if (src[j] === c) { if (c === "'" && src[j + 1] === "'") { j++; continue; } break; }
        }
        const raw = src.slice(k, j + 1);
        k = j + 1;
        return { t: "str", v: unquote(raw, line), raw, line };
      }
      let j = k;
      while (j < src.length && !/[,\[\]{}]/.test(src[j]) && !(src[j] === ":" && (isKey || /[\s,\]}]/.test(src[j + 1] ?? " ")) && (src[j + 1] === undefined || /[\s,\]}]/.test(src[j + 1])))) j++;
      const raw = src.slice(k, j).trim();
      k = j;
      if (raw[0] === "*") return alias(raw, line);
      const p = props(raw);
      return setAnchor(p.anchor, plain(p.t, line));
    }
    const node = value();
    ws();
    if (k < src.length && src.slice(k).trim()) throw new YamlError("Unexpected text after flow collection", line);
    return node;
  }

  function block(indent) {
    const s = peek();
    const t = s.slice(indentOf(s));
    if (t.startsWith("- ") || t === "-") return seq(indent);
    if (mapColon(splitComment(t)[0]) >= 0) return map(indent);
    const line = i + 1;
    i++;
    return inlineValue(splitComment(t)[0], indent - 1, line);
  }

  function map(indent) {
    const items = [];
    const node = { t: "map", items, line: i + 1 };
    for (;;) {
      const s = peek();
      if (s === null || isDocMark(s)) break;
      const d = indentOf(s);
      if (d < indent) break;
      if (d > indent) throw new YamlError("Bad indentation", i + 1);
      const [t, note] = splitComment(s.slice(d));
      const c = mapColon(t);
      if (c < 0) {
        if (t.startsWith("- ") || t === "-") break; // a sequence that belongs to the parent
        throw new YamlError("Expected a key: value", i + 1);
      }
      const rawKey = t.slice(0, c).trim();
      const key = rawKey[0] === '"' || rawKey[0] === "'" ? unquote(rawKey, i + 1) : rawKey;
      const line = i + 1, lead = takeComments();
      i++;
      const value = inlineValue(t.slice(c + 1).trim(), indent, line);
      if (key === "<<") {
        const src = value.t === "alias" ? value.node : value;
        const merged = src.t === "seq" ? src.items.map((x) => (x.node.t === "alias" ? x.node.node : x.node)) : [src];
        for (const m of merged) if (m.t === "map") for (const it of m.items) if (!items.some((x) => x.key === it.key)) items.push({ ...it, merged: true });
        continue;
      }
      items.push({ key, node: value, line, comments: lead, note: note ?? undefined });
    }
    return node;
  }

  function seq(indent) {
    const items = [];
    const node = { t: "seq", items, line: i + 1 };
    for (;;) {
      const s = peek();
      if (s === null || isDocMark(s)) break;
      const d = indentOf(s);
      if (d < indent) break;
      if (d > indent) throw new YamlError("Bad indentation", i + 1);
      const t = s.slice(d);
      if (!(t.startsWith("- ") || t === "-")) break;
      const line = i + 1, lead = takeComments();
      const after = t.slice(1);
      const col = d + 1 + indentOf(after);
      const rest = after.trim();
      const [restText, note] = splitComment(rest);
      let value;
      if (rest === "" || rest.startsWith("#")) {
        i++;
        value = inlineValue("", indent, line);
      } else if (restText.startsWith("- ") || restText === "-" || mapColon(restText) >= 0) {
        // "- key: v" or "- - x": the rest is a block that starts at this column.
        L[i] = " ".repeat(col) + rest;
        value = block(col);
      } else {
        i++;
        value = inlineValue(restText, indent, line);
      }
      items.push({ node: value, line, comments: lead, note: note && !(mapColon(restText) >= 0) ? note : undefined });
    }
    return node;
  }

  const docs = [];
  for (;;) {
    const s = peek();
    if (s === null) break;
    if (/^%/.test(s)) { i++; continue; } // directives
    if (/^\.\.\.(\s|$)/.test(s)) { i++; continue; }
    let docComments;
    if (/^---(\s|$)/.test(s)) {
      const rest = splitComment(s.slice(3).trim())[0];
      docComments = takeComments();
      const line = i + 1;
      i++;
      if (rest) { docs.push({ node: inlineValue(rest, -1, line), comments: docComments }); continue; }
      const next = peek();
      if (next === null || isDocMark(next)) { docs.push({ node: { t: "null", v: null, raw: "", line }, comments: docComments }); continue; }
    }
    const next = peek();
    if (next === null) break;
    const d = indentOf(next);
    const node = block(d);
    docs.push({ node, comments: docComments });
    const after = peek();
    if (after !== null && !isDocMark(after) && !/^%/.test(after)) throw new YamlError("Unexpected content (check indentation)", i + 1);
  }
  return { docs, trailing: comments.length ? comments : undefined };
}
