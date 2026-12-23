// The press, version 0. Turns decisions into signed images.
import { deflateSync } from "node:zlib"; import { createHash, sign, generateKeyPairSync, createPrivateKey, createPublicKey } from "node:crypto"; import { writeFileSync, readFileSync, existsSync } from "node:fs";
const u8 = v => { if (!Number.isInteger(v) || v < 0 || v > 255) throw Error(`${v} doesn't fit in one number`); return [v] }, u16 = v => [v >> 8 & 255, v & 255], u24 = v => [v >> 16 & 255, v >> 8 & 255, v & 255], i24 = v => { const n = Math.round(v * 1000); if (Math.abs(n) > 8388607) throw Error(`${v} is too big`); return u24(n < 0 ? n + 0x1000000 : n) };
const str = s => { const b = Buffer.from(s, "utf8"); return [...u16(b.length), ...b] }, list = (a, f) => [...u8(a.length), ...a.flatMap(f)];
const ID = { about: 1, allow: 2, set: 3, screen: 4, page: 5, font: 6, photo: 7, signature: 8 }, CAN = { page: 0, open: 1, download: 2, time: 3 }, KIND = { page: 5, font: 6, photo: 7 };
const crc = (() => { const t = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n }); return b => { let c = -1; for (const v of b) c = t[(c ^ v) & 255] ^ c >>> 8; return (c ^ -1) >>> 0 } })();
export function png(bytes) {
  const n = Math.ceil(bytes.length / 3), w = Math.ceil(Math.sqrt(n)), h = Math.ceil(n / w), px = Buffer.alloc(w * h * 3); px.set(bytes);
  const raw = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), px.subarray(y * w * 3, (y + 1) * w * 3)])));
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 4 + b.length); return o };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Object.assign(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]), { pixels: w * h, w, h });
}
const section = (id, d) => Buffer.concat([Buffer.from([ID[id], ...u24(d.length)]), Buffer.from(d)]);
export function image(parts, key) {
  const body = Buffer.concat(Object.entries(parts).map(([k, d]) => section(k, d))), total = 7 + body.length + (key ? 68 : 0), all = Buffer.concat([Buffer.from("APP"), Buffer.from([0, ...u24(total)]), body]);
  return key ? Buffer.concat([all, section("signature", sign("sha256", all, { key, dsaEncoding: "ieee-p1363" }))]) : all;
}
export const hash = b => createHash("sha256").update(b).digest();
export const about = (title, release) => [...str(title), ...u16(release)];
export const allow = a => list(a, ([can, what = ""]) => [CAN[can], ...str(what)]);
export const set = a => list(a, o => [KIND[o.kind], ...str(o.name), ...str(o.file), ...o.hash]);
export const font = (file, weight, fallback) => Buffer.concat([Buffer.from([...u16(weight), ...str(fallback)]), readFileSync(file)]);
export const photo = file => Buffer.concat([Buffer.from([["webp", "jpg", "png"].indexOf(file.split(".").pop())]), readFileSync(file)]);
export function key(path) { if (!existsSync(path)) writeFileSync(path, generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 }); const k = createPrivateKey(readFileSync(path)); return { key: k, open: createPublicKey(k).export({ type: "spki", format: "der" }).subarray(-65).toString("base64") } }

/* pages */
const TAG = ["", "main", "h1", "h2", "p", "nav", "a", "ul", "li", "img", "span", "br", "div"];
const PICK = { display: ["block", "flex", "grid", "inline-flex", "inline-block", "none"], "flex-direction": ["row", "column"], "align-items": ["stretch", "center", "flex-start"], "justify-content": ["flex-start", "center", "space-between"], "text-transform": ["none", "uppercase"], "white-space": ["normal", "nowrap"], position: ["static", "relative", "absolute"], "object-fit": ["fill", "cover"] };
const PROP = ["display", "flex-direction", "align-items", "justify-content", "text-transform", "white-space", "position", "object-fit", "gap", "padding", "padding-left", "padding-bottom", "margin-top", "margin-bottom", "left", "width", "height", "border-width", "border-bottom-width", "border-radius", "font-size", "width%", "min-height", "flex-basis", "max-width", "top", "letter-spacing", "line-height", "font-weight", "flex-shrink", "aspect-ratio", "color", "background-color", "border-color", "font-family", "columns", "fade", "min-width"];
const COLOR = new Set(["color", "background-color", "border-color"]);
// sizes that depend on the window become signals. Each is a clamp, a plain size, or a switch between two at a width.
export function layout(signals) {
  const units = [], idx = new Map(), u = c => { const k = c.join(); if (!idx.has(k)) { idx.set(k, units.length); units.push(c) } return idx.get(k) }, W = () => u([1, 0, 0]);
  const flat = (o) => typeof o === "number" ? { base: o, add: [] } : o.vw !== undefined && o.min === undefined ? { base: 0, add: [[W(), o.vw]] } : { base: o.min, add: [[u([o.vw, 0, -o.min]), 1], [u([o.vw, 0, -o.max]), -1]] };
  const at = signals.map(s => s.below === undefined ? { all: flat(s) } : { n: [u([-1000, 0, (s.below + .5) * 10 + .5]), u([-1000, 0, (s.below + .5) * 10 - .5])], small: flat(s.small), large: flat(s.large) });
  const mid = [], out = signals.map(() => []), BIG = 4000;
  at.forEach((s, i) => { const put = (f, n, sign) => { const row = new Map(f.add.map(([k, v]) => [k, v])); let base = f.base; if (n) { row.set(n[0], (row.get(n[0]) ?? 0) + sign * BIG); row.set(n[1], (row.get(n[1]) ?? 0) - sign * BIG); if (sign > 0) base -= BIG } out[i].push(mid.length); mid.push({ row, base }) }; if (s.all) put(s.all); else { put(s.small, s.n, 1); put(s.large, s.n, -1) } });
  const A = [0, 1, 2].flatMap(r => units.map(c => c[r])), B = [...units.map((_, r) => mid.map(m => m.row.get(r) ?? 0)), mid.map(m => m.base)].flat(), C = [...mid.map((_, r) => out.map(o => o.includes(r) ? 1 : 0)), out.map(() => 0)].flat();
  return { n: [2, units.length, mid.length, signals.length], w: [...A, ...B, ...C] };
}
export function page({ title, signals, styles, top }, fonts) {
  const colors = [], words = [], goes = [], names = Object.keys(signals), once = (a, v) => { const k = JSON.stringify(v), i = a.findIndex(x => JSON.stringify(x) === k); return i < 0 ? a.push(v) - 1 : i }, rgba = c => { const m = c.match(/^#(..)(..)(..)$/); return m ? [...m.slice(1).map(h => parseInt(h, 16)), 255] : c.match(/[\d.]+/g).map((v, i) => i < 3 ? +v : Math.round(v * 255)) };
  const sn = Object.keys(styles), decl = ([k, v]) => { const p = PROP.indexOf(k); if (p < 0) throw Error("no such property: " + k); const S = v => names.indexOf(v.slice(1)); if (Array.isArray(v)) return [p, 4, S(v[0]), PICK[k].indexOf(v[1]), PICK[k].indexOf(v[2])]; if (PICK[k]) return [p, 0, ...i24(PICK[k].indexOf(v))]; if (COLOR.has(k)) return [p, 0, ...i24(once(colors, rgba(v)))]; if (k === "font-family") return [p, 0, ...i24(fonts.indexOf(v))]; if (typeof v === "string") { if (S(v) < 0) throw Error("no such size: " + v); return [p, 1, ...i24(S(v))] } return [p, 0, ...i24(v)] };
  const blocks = sn.flatMap((n, i) => Object.entries({ "": 0, hover: 1, "link hover": 2 }).flatMap(([w, id]) => { const d = w ? styles[n][w] : Object.fromEntries(Object.entries(styles[n]).filter(([k]) => k !== "hover" && k !== "link hover")); return d ? [[i + 1, id, ...list(Object.entries(d), decl)]] : [] }));
  const node = o => { if (typeof o === "string") return [0, 0, 0, 0, ...u16(once(words, o) + 1), 0]; const { tag, style, to, note, photo, hide, in: kids = [] } = o; if (style && !sn.includes(style)) throw Error("no such style: " + style); return [TAG.indexOf(tag), style ? sn.indexOf(style) + 1 : 0, photo ?? (to ? once(goes, to) + 1 : 0), hide ? 1 : 0, ...u16(note ? once(words, note) + 1 : 0), ...u8(kids.length), ...kids.flatMap(node)] };
  const tree = node(top), L = layout(Object.values(signals));
  return [...str(title), ...list(colors, c => c), 3, ...L.n, ...L.w.flatMap(i24), ...u16(words.length), ...words.flatMap(str), ...list(goes, ([can, to]) => [CAN[can], ...str(to)]), ...u8(blocks.length), ...blocks.flat(), ...tree];
}
