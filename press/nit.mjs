// Opens a nit into something that can be changed, and writes it back. Opening and closing changes nothing.
import { deflateSync, deflateRawSync } from "node:zlib"; import { createHash, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Bytes, readCover, unpack, picture, KIND, CAN, TAG, PICK, PROP, SELF } from "../public/transposer.js";

const u8 = v => { if (!Number.isInteger(v) || v < 0 || v > 255) throw Error(`${v} doesn't fit in one number`); return [v] }, u16 = v => { if (v > 65535) throw Error("too long"); return [v >> 8, v & 255] }, u24 = v => [v >> 16 & 255, v >> 8 & 255, v & 255];
const i24 = v => { const n = Math.round(v * 1000); if (Math.abs(n) > 8388607) throw Error(`${v} is too big`); return u24(n < 0 ? n + 0x1000000 : n) };
const str = s => { const b = Buffer.from(s, "utf8"); return [...u16(b.length), ...b] }, list = (a, f) => [...u8(a.length), ...a.flatMap(f)];
const NAME = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [v, k])), DOES = { page: 0, ...CAN }, DO = Object.fromEntries(Object.entries(DOES).map(([k, v]) => [v, k])), TYPE = ["webp", "jpg", "png"];
export const hash = b => createHash("sha256").update(b).digest("hex");

/* ---- layers ---- */
const OPEN = { page: openPage, font: r => ({ weight: r.u16(), fallback: r.str(), file: Buffer.from(r.take(r.b.length - r.p)) }), photo: r => ({ type: TYPE[r.u8()], file: Buffer.from(r.take(r.b.length - r.p)) }), screen: r => r.b };
const CLOSE = { page: closePage, font: f => Buffer.concat([Buffer.from([...u16(f.weight), ...str(f.fallback)]), f.file]), photo: p => Buffer.concat([Buffer.from([TYPE.indexOf(p.type)]), p.file]), screen: b => Buffer.from(b) };
const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
// { title, release, description, allow: [[can, address]], layers: [{ kind, name, data }] }
export async function open(file) {
  const b = readFileSync(file); if (b.subarray(0, 3).toString() !== "NIT" || b[3] !== 1) throw Error(`${file} isn't a version 1 nit`);
  const end = 7 + b.readUIntBE(4, 3), c = readCover(b.subarray(7, end)); let at = end + 64;
  const layers = []; for (const l of c.layers) { const stored = b.subarray(at, at += l.size), plain = await unpack(stored, l.full); layers.push({ kind: NAME[l.kind], name: l.name, data: OPEN[NAME[l.kind]](new Bytes(plain)), was: { stored, plain, full: l.full, hash: l.hash } }) }
  if (at !== b.length) throw Error(`${file} is damaged`);
  return { title: c.title, release: c.release, description: c.description, allow: c.allow.map(a => [DO[a.can], a.what]), layers };
}
// With a key, the nit is signed and ready to run. Without one, it's a draft: every layer keeps the fingerprint it was last signed with, so pressing can say what changed.
export function close(nit, key) {
  const layers = nit.layers.map(l => {
    const plain = Buffer.from(CLOSE[l.kind](l.data)); let stored = plain, full = 0; if (l.was && same(plain, l.was.plain)) ({ stored, full } = l.was); else { const small = deflateRawSync(plain, { level: 9 }); if (small.length < plain.length) { stored = small; full = plain.length } }
    return { ...l, stored, full, hash: key ? hash(stored) : l.was?.hash ?? "0".repeat(64) };
  });
  const cover = Buffer.from([...str(nit.title), ...u16(nit.release), ...str(nit.description), ...list(nit.allow, ([can, what = ""]) => [DOES[can], ...str(what)]), ...u16(layers.length), ...layers.flatMap(l => [KIND[l.kind], ...str(l.name), ...u24(l.stored.length), ...u24(l.full), ...Buffer.from(l.hash, "hex")])]);
  const top = Buffer.concat([Buffer.from("NIT"), Buffer.from([1, ...u24(cover.length)]), cover]);
  return Buffer.concat([top, key ? sign("sha256", top, { key, dsaEncoding: "ieee-p1363" }) : Buffer.alloc(64), ...layers.map(l => l.stored)]);
}
export const save = (file, nit, key) => writeFileSync(file, close(nit, key));
export const changed = nit => nit.layers.filter(l => !l.was || !same(CLOSE[l.kind](l.data), l.was.plain) || hash(l.was.stored) !== l.was.hash).map(l => l.name);
export const layer = (nit, name) => nit.layers.find(l => l.name === name)?.data;

/* ---- seeing a nit: the same pixels, as a PNG that any viewer can open ---- */
const crc = (() => { const t = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n }); return b => { let c = -1; for (const v of b) c = t[(c ^ v) & 255] ^ c >>> 8; return (c ^ -1) >>> 0 } })();
export function png(bytes) {
  const { w, h } = picture(bytes), px = Buffer.alloc(w * h * 3); px.set(bytes);
  const raw = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), px.subarray(y * w * 3, (y + 1) * w * 3)])));
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 4 + b.length); return o };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2], 8);
  return Object.assign(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]), { w, h });
}

/* ---- pages ---- */
// { title, colors, sizes, styles: { name: { property: value, hover: {}, "link hover": {}, here: {} } }, top: { tag, style, to: [can, address], note, photo, hide, in: [] } }
// "$0" is the first number that comes out of the page's layout math. Text is a plain string inside "in".
const WHEN = ["", "hover", "link hover", "here"], PROPS = PROP.map(([n, u]) => u === "%" ? n + "%" : u === "columns" || u === "fade" ? u : n), UNIT = PROP.map(p => p[1]);
const hex = v => v.toString(16).padStart(2, "0"), colorOf = c => c[3] === 255 ? "#" + c.slice(0, 3).map(hex).join("") : `rgba(${c.slice(0, 3)},${+(c[3] / 255).toFixed(4)})`;
const toColor = c => { const m = c.match(/^#(..)(..)(..)$/); return m ? [...m.slice(1).map(h => parseInt(h, 16)), 255] : c.match(/[\d.]+/g).map((v, i) => i < 3 ? +v : Math.round(v * 255)) };
function openPage(r) {
  const title = r.str(), colors = r.list(r => colorOf([...r.take(4)])), L = r.u8(), n = [...r.take(L + 1)]; let count = 0; for (let i = 0; i < L; i++) count += (n[i] + 1) * n[i + 1];
  const w = Array.from({ length: count }, () => r.i24() / 1000), words = r.list(r => r.str(), r.u16()), goes = r.list(r => [DO[r.u8()], r.str()]), styles = {};
  r.list(r => { const id = r.u8(), when = WHEN[r.u8()], set = r.list(r => [r.u8(), r.u8(), r.i24()]), s = styles["s" + id] ??= {}, to = when ? s[when] = {} : s;
    for (const [p, how, v] of set) { const k = PROPS[p], u = UNIT[p], pick = PICK[PROP[p][0]]; to[k] = how === 4 ? ["$" + (v >> 16 & 255), pick[v >> 8 & 255], pick[v & 255]] : how === 1 ? "$" + v / 1000 : u === "pick" ? pick[v / 1000] : u === "color" ? colors[v / 1000] : u === "font" ? "font " + v / 1000 : v / 1000 } });
  const node = () => { const [tag, style, goesTo, hide] = r.take(4), word = r.u16(), kids = r.u8(); if (!tag) return words[word - 1]; const o = { tag: TAG[tag] }; if (style) o.style = "s" + style; if (goesTo) o.tag === "img" ? o.photo = goesTo === SELF ? "self" : goesTo : o.to = goes[goesTo - 1]; if (hide) o.hide = true; if (word) o.note = words[word - 1]; if (kids) o.in = Array.from({ length: kids }, node); return o };
  return { title, sizes: { n, w }, styles, top: node() };
}
function closePage({ title, sizes, styles, top }) {
  if (!sizes.n) sizes = layout(sizes); const names = Object.keys(sizes.names ?? {}), size = v => { const i = /^\$\d+$/.test(v) ? +v.slice(1) : names.indexOf(v.slice(1)); if (i < 0 || i >= sizes.n.at(-1)) throw Error("no such size: " + v); return i };
  const colors = [], words = [], goes = [], once = (a, v) => { const k = JSON.stringify(v), i = a.findIndex(x => JSON.stringify(x) === k); return i < 0 ? a.push(v) - 1 : i }, sn = Object.keys(styles);
  const decl = ([k, v]) => { const p = PROPS.indexOf(k), u = UNIT[p], pick = PICK[k], at = x => { const i = pick.indexOf(x); if (i < 0) throw Error(`${k} can't be ${x}`); return i }; if (p < 0) throw Error("no such property: " + k);
    if (Array.isArray(v)) return [p, 4, size(v[0]), at(v[1]), at(v[2])]; if (u === "pick") return [p, 0, ...i24(at(v))]; if (u === "color") return [p, 0, ...i24(once(colors, toColor(v)))]; if (u === "font") return [p, 0, ...i24(+v.slice(5))];
    return typeof v === "string" ? [p, 1, ...i24(size(v))] : [p, 0, ...i24(v)] };
  const blocks = sn.flatMap((n, i) => WHEN.flatMap((w, id) => { const d = w ? styles[n][w] : Object.fromEntries(Object.entries(styles[n]).filter(([k]) => !WHEN.includes(k))); return d ? [[i + 1, id, ...list(Object.entries(d), decl)]] : [] }));
  const node = o => { if (typeof o === "string") return [0, 0, 0, 0, ...u16(once(words, o) + 1), 0]; const { tag, style, to, note, photo, hide, in: kids = [] } = o; if (style && !sn.includes(style)) throw Error("no such style: " + style); if (!TAG.includes(tag)) throw Error("no such element: " + tag);
    return [TAG.indexOf(tag), style ? sn.indexOf(style) + 1 : 0, (photo === "self" ? SELF : photo) ?? (to ? once(goes, to) + 1 : 0), hide ? 1 : 0, ...u16(note ? once(words, note) + 1 : 0), ...u8(kids.length), ...kids.flatMap(node)] };
  const tree = node(top); return Buffer.from([...str(title), ...list(colors, c => c), sizes.n.length - 1, ...sizes.n, ...sizes.w.flatMap(i24), ...u16(words.length), ...words.flatMap(str), ...list(goes, ([can, to]) => [DOES[can], ...str(to)]), ...u8(blocks.length), ...blocks.flat(), ...tree]);
}
// Sizes that depend on the window, for a new page. Each is { min, vw, max }, { vw }, a plain number, or { below, small, large }. Returns the multiply-and-add layers that work them out.
export function layout(sizes) {
  const units = [], idx = new Map(), u = c => { const k = c.join(); if (!idx.has(k)) { idx.set(k, units.length); units.push(c) } return idx.get(k) }, all = Object.values(sizes), BIG = 4000;
  const flat = o => typeof o === "number" ? { base: o, add: [] } : o.min === undefined ? { base: 0, add: [[u([1, 0, 0]), o.vw]] } : { base: o.min, add: [[u([o.vw, 0, -o.min]), 1], [u([o.vw, 0, -o.max]), -1]] };
  const at = all.map(s => s.below === undefined ? { all: flat(s) } : { n: [u([-1000, 0, (s.below + .5) * 10 + .5]), u([-1000, 0, (s.below + .5) * 10 - .5])], small: flat(s.small), large: flat(s.large) }), mid = [], out = all.map(() => []);
  at.forEach((s, i) => { const put = (f, n, sign) => { const row = new Map(f.add); let base = f.base; if (n) { row.set(n[0], (row.get(n[0]) ?? 0) + sign * BIG); row.set(n[1], (row.get(n[1]) ?? 0) - sign * BIG); if (sign > 0) base -= BIG } out[i].push(mid.length); mid.push({ row, base }) }; if (s.all) put(s.all); else { put(s.small, s.n, 1); put(s.large, s.n, -1) } });
  return { names: sizes, n: [2, units.length, mid.length, all.length], w: [...[0, 1, 2].flatMap(r => units.map(c => c[r])), ...units.flatMap((_, r) => mid.map(m => m.row.get(r) ?? 0)), ...mid.map(m => m.base), ...mid.flatMap((_, r) => out.map(o => +o.includes(r))), ...out.map(() => 0)] };
}
