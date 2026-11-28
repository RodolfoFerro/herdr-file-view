// JSON (and JSONC: // and /* */ comments, trailing commas) into the same nodes as yaml.js,
// keeping key order, comments and line numbers.

export class JsonError extends Error {
  constructor(message, line) { super(`${message} (line ${line})`); this.line = line; }
}

const ESC = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", "/": "/", "\\": "\\", '"': '"' };
const NUM = /-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;

export function parseJson(text) {
  let k = 0, line = 1, pending = [];
  const fail = (m) => { throw new JsonError(m, line); };
  const take = () => { const c = pending.map((x) => x.text); pending = []; return c.length ? c : undefined; };

  function ws() {
    for (;;) {
      const c = text[k];
      if (c === "\n") { line++; k++; }
      else if (c === " " || c === "\t" || c === "\r" || c === "﻿") k++;
      else if (c === "/" && text[k + 1] === "/") {
        const e = text.indexOf("\n", k);
        const end = e < 0 ? text.length : e;
        pending.push({ text: text.slice(k + 2, end).trim(), line });
        k = end;
      } else if (c === "/" && text[k + 1] === "*") {
        const e = text.indexOf("*/", k + 2);
        if (e < 0) fail("Unclosed /* comment");
        const body = text.slice(k + 2, e);
        for (const l of body.split("\n")) { const s = l.replace(/^\s*\*?\s?/, "").trimEnd(); if (s) pending.push({ text: s, line }); line += 1; }
        line -= 1;
        k = e + 2;
      } else return;
    }
  }

  function str() {
    k++;
    let out = "", start = k;
    for (;;) {
      const c = text[k];
      if (c === undefined || c === "\n") fail("Unclosed string");
      if (c === '"') { out += text.slice(start, k); k++; return out; }
      if (c === "\\") {
        out += text.slice(start, k);
        const e = text[k + 1];
        if (e === "u") { out += String.fromCharCode(parseInt(text.slice(k + 2, k + 6), 16)); k += 6; }
        else { out += ESC[e] ?? e; k += 2; }
        start = k;
        continue;
      }
      k++;
    }
  }

  function value() {
    ws();
    const c = text[k], ln = line;
    if (c === "{" || c === "[") {
      const isMap = c === "{", close = isMap ? "}" : "]", items = [];
      k++;
      for (;;) {
        ws();
        if (text[k] === close) { k++; break; }
        const comments = take(), at = line;
        let key;
        if (isMap) {
          if (text[k] !== '"') fail('Expected a "key"');
          key = str();
          ws();
          if (text[k] !== ":") fail('Expected ":"');
          k++;
        }
        const node = value();
        const item = isMap ? { key, node, line: at, comments } : { node, line: at, comments };
        items.push(item);
        const end = line;
        ws();
        const comma = text[k] === ",";
        if (comma) { k++; ws(); }
        // A comment on the line where the value ends is that entry's note.
        const same = pending.filter((x) => x.line === end);
        if (same.length) { item.note = same.map((x) => x.text).join(" "); pending = pending.filter((x) => x.line !== end); }
        if (comma) continue;
        if (text[k] === close) { k++; break; }
        fail(`Expected "," or "${close}"`);
      }
      return { t: isMap ? "map" : "seq", items, line: ln };
    }
    if (c === '"') { const v = str(); return { t: "str", v, raw: v, line: ln }; }
    for (const [word, t, v] of [["true", "bool", true], ["false", "bool", false], ["null", "null", null]]) {
      if (text.startsWith(word, k)) { k += word.length; return { t, v, raw: word, line: ln }; }
    }
    NUM.lastIndex = k;
    const m = NUM.exec(text);
    if (m && m[0]) { k += m[0].length; return { t: "num", v: m[0], raw: m[0], line: ln }; }
    fail(c === undefined ? "Unexpected end of file" : `Unexpected "${c}"`);
  }

  const node = value();
  ws();
  const trailing = take();
  if (k < text.length) fail("Unexpected text after the value");
  return { docs: [{ node }], trailing };
}
