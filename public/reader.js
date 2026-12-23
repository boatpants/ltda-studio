// The reader, version 0. It runs images. It never runs anything an image says that the image's signer did not declare.
const text = new TextDecoder(), hexOf = b => [...b].map(v => v.toString(16).padStart(2, "0")).join("");
export const SECTION = { about: 1, allow: 2, set: 3, screen: 4, page: 5, font: 6, photo: 7, signature: 8 };
export const CAN = { open: 1, download: 2, time: 3 };
class Refused extends Error {}
const refuse = why => { throw new Refused(why) };

/* ---- 1. picture to numbers ---------------------------------------------------------------- */
export async function numbers(file) {
  const b = new Uint8Array(file), v = new DataView(b.buffer, b.byteOffset, b.length), parts = [];
  if (b.length < 45 || v.getUint32(0) !== 0x89504e47) refuse("This isn't an app image.");
  const w = v.getUint32(16), h = v.getUint32(20), n = w * 3;
  if (b[24] !== 8 || b[25] !== 2 || b[28]) refuse("This image has been converted by another tool, and its numbers are gone.");
  if (w > 8192 || h > 8192 || w * h > 16e6) refuse("This image is too large.");
  for (let p = 8; p + 8 <= b.length;) { const len = v.getUint32(p); if (v.getUint32(p + 4) === 0x49444154) parts.push(b.subarray(p + 8, p + 8 + len)); p += 12 + len }
  const raw = new Uint8Array(h * (n + 1)), from = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate")).getReader(); let at = 0;
  for (let s; !(s = await from.read()).done; at += s.value.length) { if (at + s.value.length > raw.length) { from.cancel(); refuse("This image is damaged.") } raw.set(s.value, at) }
  if (at !== raw.length) refuse("This image is damaged.");
  const out = new Uint8Array(h * n);
  for (let y = 0; y < h; y++) for (let x = 0, kind = raw[y * (n + 1)], o = y * n; x < n; x++) {
    const A = x > 2 ? out[o + x - 3] : 0, B = y ? out[o + x - n] : 0, C = x > 2 && y ? out[o + x - n - 3] : 0, q = A + B - C, a = Math.abs(q - A), c = Math.abs(q - B), d = Math.abs(q - C);
    out[o + x] = raw[y * (n + 1) + 1 + x] + [0, A, B, (A + B) >> 1, a <= c && a <= d ? A : c <= d ? B : C][kind];
  }
  out.w = w; out.h = h; return out;
}

/* ---- 2. who made it, and is it untouched? ------------------------------------------------- */
export class Bytes {
  constructor(b) { this.b = b; this.p = 0 }
  take(n) { if (n < 0 || this.p + n > this.b.length) refuse("This image is damaged."); return this.b.subarray(this.p, this.p += n) }
  u8() { return this.take(1)[0] } u16() { const t = this.take(2); return t[0] << 8 | t[1] } u24() { const t = this.take(3); return t[0] << 16 | t[1] << 8 | t[2] }
  i24() { const v = this.u24(); return v > 0x7fffff ? v - 0x1000000 : v } str() { return text.decode(this.take(this.u16())) }
  list(f, n = this.u8()) { return Array.from({ length: n }, () => f(this)) }
}
export const readKey = b64 => crypto.subtle.importKey("raw", Uint8Array.from(atob(b64), c => c.charCodeAt(0)), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
// An image is accepted only if the trusted key signed it, or an already accepted image vouches for its exact contents.
export async function accept(px, { key, hash }) {
  const r = new Bytes(px); if (text.decode(r.take(3)) !== "APP") refuse("This isn't an app image.");
  const version = r.u8(); if (version !== 0) refuse(`This image needs a newer reader (format ${version}).`);
  const end = r.u24(), body = new Bytes(px.subarray(0, end)); if (end > px.length) refuse("This image is damaged."); body.p = 7;
  if (px.subarray(end).some(v => v)) refuse("There's something in this image after the app ends.");
  const got = {}; let signature = null, signed = 0;
  while (body.p < end) { const at = body.p, id = body.u8(), data = body.take(body.u24()); if (signature) refuse("Something was added after the signature."); if (id === SECTION.signature) { signature = data; signed = at } else (got[id] ??= []).push(data) }
  if (hash) { if (hexOf(new Uint8Array(await crypto.subtle.digest("SHA-256", px.subarray(0, end)))) !== hash) refuse("This image isn't the one its app was signed with.") }
  else {
    if (!signature) refuse("This image isn't signed.");
    if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, px.subarray(0, signed))) refuse("The signature doesn't match. This image was changed, or someone else made it.");
  }
  return got;
}
export function describe(got) {
  const a = got[SECTION.about] && new Bytes(got[SECTION.about][0]), l = got[SECTION.allow] && new Bytes(got[SECTION.allow][0]), s = got[SECTION.set] && new Bytes(got[SECTION.set][0]);
  return { title: a?.str() ?? "", release: a?.u16() ?? 0, allow: l?.list(r => ({ can: r.u8(), what: r.str() })) ?? [], set: s?.list(r => ({ kind: r.u8(), name: r.str(), file: r.str(), hash: hexOf(r.take(32)) })) ?? [] };
}

/* ---- 3. what it may do -------------------------------------------------------------------- */
// Not on the list means no. A rule ending in / covers everything under it; anything else must match exactly.
export function may(allow, can, what = "") {
  if (can === CAN.time) return allow.some(a => a.can === can);
  let u; try { u = new URL(what, "https://here.invalid") } catch { return false }
  if (u.protocol === "mailto:" || u.protocol === "tel:") return can === CAN.open && allow.some(a => a.can === can && a.what === what);
  if (u.protocol !== "https:" || u.username || u.password) return false;
  return allow.some(a => { if (a.can !== can) return false; const r = new URL(a.what, "https://here.invalid"); return r.origin === u.origin && (r.pathname.endsWith("/") && r.pathname.length > 1 ? u.pathname.startsWith(r.pathname) : u.pathname === r.pathname) });
}

/* ---- 4. the math: numbers in, multiply and add, numbers out ------------------------------- */
const flow = (layers, x) => (layers.forEach(([m, r, c], q) => { const y = new Float64Array(c); for (let i = 0; i < r; i++) { const v = i < r - 1 ? x[i] : 1; if (v) for (let j = 0; j < c; j++) y[j] += v * m[i * c + j] } x = q < layers.length - 1 ? y.map(v => v > 0 ? v : 0) : y }), x);

/* ---- 5a. screen apps: the image draws every pixel ----------------------------------------- */
const on = (b, k) => b[k >> 3] >> (7 - k % 8) & 1, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1];
export function openScreen(b) {
  const r = new Bytes(b), W = r.u8(), H = r.u8(), tick = r.u8() * 10, size = r.u8(), kind = r.u8(), pal = r.list(r => `rgb(${r.take(3)})`);
  const grid = () => { const L = r.u8(); if (L < 1 || L > 6) refuse("This image is damaged."); const n = r.take(L + 1), s = r.u8(); return Array.from({ length: L }, (_, i) => { const a = n[i] + 1, c = n[i + 1]; return [Float64Array.from(r.take(a * c), v => (v - 128) / s), a, c] }) };
  if (W < 8 || H < 8) refuse("This image is damaged.");
  const A = { W, H, tick, size, kind, pal, touch: grid(), main: grid() };
  if (!kind) { A.wire = r.take(A.main[0][1] - 1); A.map = []; while (A.map.length < 1200) { const v = r.u8(), n = r.u8(); if (!n) refuse("This image is damaged."); for (let k = 0; k < n; k++) A.map.push(v) } }
  A.stamps = r.list(r => [...r.take(13)]); A.bits = A.stamps.map(q => r.take(Math.ceil(q[6] * q[7] * q[12] / 8)));
  A.styleAt = r.p + 1; A.styles = r.list(r => [...r.take(8)]); A.boxes = r.list(r => { const q = [...r.take(8)]; return { q, text: r.take(q[7] || 2) } });
  A.font = r.list(r => ({ wide: r.u8(), lines: r.list(r => { const n = r.u8(), f = r.take(Math.ceil(n / 8)), x = r.take(n), y = r.take(n); return Array.from({ length: n }, (_, k) => [x[k] / 250, .22 - y[k] / 250, on(f, k)]) }) }));
  A.outs = A.main[A.main.length - 1][2]; A.keys = A.touch[A.touch.length - 1][2] - A.boxes.filter(o => o.q[5] < 255).length; return A;
}
function letter(c, g, x, y, em) {
  for (const L of g.lines) {
    const n = L.length; if (n < 2) continue; const s = L.findIndex(q => q[2]), P = s < 0 ? [mid(L[0], L[n - 1]), ...L] : [...L.slice(s), ...L.slice(0, s)], at = q => [x + q[0] * em, y + q[1] * em];
    c.moveTo(...at(P[0])); for (let i = 1; i <= P.length; i++) { const q = P[i % P.length]; if (q[2]) { c.lineTo(...at(q)); continue } const r = P[(i + 1) % P.length], e = r[2] ? r : mid(q, r); c.quadraticCurveTo(...at(q), ...at(e)); if (r[2]) i++ } c.closePath();
  }
}
export function screen(canvas, data, allow) {
  const A = openScreen(data), FINE = 8, mem = new Float64Array(48), at = { x: 0, y: 0, here: 0, held: 0, tapped: 0 }, off = new AbortController(), listen = (t, f) => canvas.addEventListener(t, f, { signal: off.signal });
  if (A.tick && !may(allow, CAN.time)) refuse("This app wants to run on its own, and that wasn't declared.");
  canvas.width = A.W * FINE; canvas.height = A.H * FINE; canvas.style.touchAction = A.tick ? "none" : "pan-y";
  const c = canvas.getContext("2d"), box = (X, Y, w, h, n) => { c.fillStyle = A.pal[n]; c.fillRect(X, Y, w, h) };
  function pass(start, press) {
    const T = flow(A.touch, [at.x, at.y, start ? 0 : at.here, start ? 0 : press, start]).map(v => v > 0 ? v : 0), k = T.slice(0, A.keys), M = A.kind ? A.outs : 0;
    const y = flow(A.main, A.kind ? [...mem.slice(0, M), ...k] : Array.from(A.wire, i => i < 48 ? mem[i] : k[i - 48]));
    c.setTransform(FINE, 0, 0, FINE, 0, 0); box(0, 0, A.W, A.H, 0);
    if (A.kind) for (let i = 0; i < M; i++) mem[i] = Math.max(-99, Math.min(99, Math.round(y[i])));
    else { const o = A.map.map(v => v === 255 || (v > 0 && y[v - 1] > 0)); for (let i = 0; i < 48; i++) mem[i] = +!!o[i]; for (let i = 0; i < 576; i++) { const n = (o[48 + i] ? 1 : 0) + (o[624 + i] ? 2 : 0); if (n) box(i % 24 * A.size, (i / 24 | 0) * A.size, A.size, A.size, n) } }
    A.stamps.forEach(([mx, ax, ox, my, ay, oy, w, h, sx, sy, n, mf], t) => { const X = ox + (mx < 255 ? ax * mem[mx] : 0), Y = oy + (my < 255 ? ay * mem[my] : 0), f = mf < 255 ? mem[mf] * w * h : 0; for (let q = 0; q < w * h; q++) if (on(A.bits[t], f + q)) box(X + q % w * sx, Y + (q / w | 0) * sy, sx, sy, n) });
    for (const { q: [X, Y, w, h, st, gl, sz, n], text } of A.boxes) {
      const G = A.styles[st], lit = gl < 255 && T[gl] > 0, fill = G[lit ? 4 : 0], edge = G[lit ? 5 : 1], bw = G[2] / 8, em = sz / 8;
      c.beginPath(); c.roundRect(X + bw / 2, Y + bw / 2, w - bw, h - bw, Math.max(0, G[3] / 8 - bw / 2)); if (fill < 255) { c.fillStyle = A.pal[fill]; c.fill() } if (edge < 255 && bw) { c.strokeStyle = A.pal[edge]; c.lineWidth = bw; c.stroke() }
      const L = (n ? [...text] : [text[1] + mem[text[0]]]).map(i => A.font[i]).filter(Boolean); let x = X + w / 2 - L.reduce((a, g) => a + g.wide, 0) / 500 * em;
      c.beginPath(); for (const g of L) { letter(c, g, x, Y + h / 2 + .36 * em, em); x += g.wide / 250 * em } c.fillStyle = A.pal[G[lit ? 7 : 6]]; c.fill();
    }
  }
  const where = e => { const r = canvas.getBoundingClientRect(); at.x = Math.floor((e.clientX - r.left) / r.width * A.W); at.y = Math.floor((e.clientY - r.top) / r.height * A.H); at.here = +(at.x >= 0 && at.y >= 0 && at.x < A.W && at.y < A.H); if (!at.here) at.x = at.y = 0 };
  listen("pointerdown", e => { if (e.button) return; where(e); at.held = at.tapped = at.here; try { canvas.setPointerCapture(e.pointerId) } catch { } if (!A.tick) pass(0, 1) });
  listen("pointermove", e => { where(e); if (e.buttons) at.held = at.here; if (!A.tick) pass(0, 0) });
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) listen(t, e => { at.held = 0; if (t !== "pointerup" || e.pointerType !== "mouse") at.here = 0; if (!A.tick) pass(0, 0) });
  listen("contextmenu", e => e.preventDefault());
  pass(1, 0);
  const timer = A.tick && setInterval(() => { if (document.hidden) return; const p = at.held || at.tapped; at.tapped = 0; pass(0, p) }, A.tick);
  return { stop() { clearInterval(timer); off.abort() } };
}

/* ---- 5b. pages: the image lists words, links and styles, and real page elements are made from them ---- */
export const TAG = ["", "main", "h1", "h2", "p", "nav", "a", "ul", "li", "img", "span", "br", "div"], EASE = "ease";
export const PICK = {
  display: ["block", "flex", "grid", "inline-flex", "inline-block", "none"], "flex-direction": ["row", "column"], "align-items": ["stretch", "center", "flex-start"], "justify-content": ["flex-start", "center", "space-between"],
  "text-transform": ["none", "uppercase"], "white-space": ["normal", "nowrap"], position: ["static", "relative", "absolute"], "object-fit": ["fill", "cover"], "flex-wrap": ["nowrap", "wrap"]
};
// number: the property's id in the format. Only ever add to the end.
export const PROP = [["display", "pick"], ["flex-direction", "pick"], ["align-items", "pick"], ["justify-content", "pick"], ["text-transform", "pick"], ["white-space", "pick"], ["position", "pick"], ["object-fit", "pick"],
["gap", "px"], ["padding", "px"], ["padding-left", "px"], ["padding-bottom", "px"], ["margin-top", "px"], ["margin-bottom", "px"], ["left", "px"], ["width", "px"], ["height", "px"], ["border-width", "px"], ["border-bottom-width", "px"], ["border-radius", "px"], ["font-size", "px"],
["width", "%"], ["min-height", "svh"], ["flex-basis", "ch"], ["max-width", "ch"], ["top", "em"], ["letter-spacing", "em"], ["line-height", ""], ["font-weight", ""], ["flex-shrink", ""], ["aspect-ratio", ""],
["color", "color"], ["background-color", "color"], ["border-color", "color"], ["font-family", "font"], ["grid-template-columns", "columns"], ["transition", "fade"], ["min-width", "px"], ["flex-wrap", "pick"], ["row-gap", "px"]];
function openPage(b) {
  const r = new Bytes(b), P = { title: r.str(), colors: r.list(r => { const t = r.take(4); return `rgb(${t[0]} ${t[1]} ${t[2]} / ${t[3] / 255})` }) };
  const L = r.u8(), n = [...r.take(L + 1)]; P.layout = Array.from({ length: L }, (_, i) => { const a = n[i] + 1, c = n[i + 1]; return [Float64Array.from({ length: a * c }, () => r.i24() / 1000), a, c] });
  P.words = r.list(r => r.str(), r.u16()); P.goes = r.list(r => ({ can: r.u8(), to: r.str() }));
  P.styles = r.list(r => ({ id: r.u8(), when: r.u8(), set: r.list(r => [r.u8(), r.u8(), r.i24()]) }));
  let left = 2000; const node = deep => { if (--left < 0 || deep > 40) refuse("This image is damaged."); const [tag, style, goes, hide] = r.take(4), word = r.u16(), kids = r.u8(); return { tag, style, goes, hide, word, kids: Array.from({ length: kids }, () => node(deep + 1)) } };
  P.top = node(0); return P;
}
const value = (P, [prop, how, v], fonts) => {
  const [name, unit] = PROP[prop] ?? refuse("This image needs a newer reader."), opts = PICK[name];
  if (unit === "pick") return how === 4 ? null : opts[v / 1000] ?? opts[0];
  if (unit === "color") return P.colors[v / 1000]; if (unit === "font") return fonts[v / 1000] ?? "sans-serif";
  const x = how === 1 ? unit === "px" || unit === "columns" ? `var(--n${v / 1000})` : `calc(var(--u${v / 1000}) * 1${unit})` : unit === "columns" || unit === "fade" ? v / 1000 : v / 1000 + unit;
  return unit === "columns" ? `repeat(auto-fill,minmax(min(100%,${how === 1 ? x : x + "px"}),1fr))` : unit === "fade" ? `color ${x}s ${EASE},border-color ${x}s ${EASE}` : x;
};
const RESET = `:host{all:initial;display:block}*{box-sizing:border-box;margin:0;padding:0;border:0 solid;font:inherit;letter-spacing:inherit;color:inherit;text-decoration:none;list-style:none}img{display:block;max-width:100%}a{-webkit-tap-highlight-color:transparent}:focus-visible{outline:2px solid currentColor;outline-offset:4px}`;
function build(P, { sheet, fonts, allow, pages, now, href, go, photo }) {
  sheet.replaceSync(RESET); const picks = [];
  for (const s of P.styles) {
    const me = `.s${s.id}`, sel = [me, `${me}:hover`, `a:hover ${me}`, `${me}[aria-current]`][s.when] ?? refuse("This image needs a newer reader."); let css = "";
    for (const d of s.set) { const name = PROP[d[0]]?.[0]; if (d[1] === 4) { const v = d[2]; picks.push([sel, name, v >> 16, v >> 8 & 255, v & 255]) } else css += `${name}:${value(P, d, fonts)};` }
    const rule = `${sel}{${css}}`; sheet.insertRule(s.when === 1 || s.when === 2 ? `@media(hover:hover){${rule}}` : rule, sheet.cssRules.length);
  }
  const vars = sheet.insertRule(":host{}", sheet.cssRules.length), switches = picks.map(([sel]) => sheet.insertRule(`${sel}{}`, sheet.cssRules.length));
  const size = () => { const n = flow(P.layout, [innerWidth / 100, innerHeight / 100]); n.forEach((v, i) => { const s = sheet.cssRules[vars].style; s.setProperty(`--n${i}`, v.toFixed(3) + "px"); s.setProperty(`--u${i}`, v.toFixed(3)) }); picks.forEach(([, name, sig, a, b], i) => sheet.cssRules[switches[i]].style.setProperty(name, PICK[name][n[sig] > .5 ? b : a])) };
  const make = o => {
    if (!o.tag) return document.createTextNode(P.words[o.word - 1] ?? "");
    const e = document.createElement(TAG[o.tag] ?? refuse("This image needs a newer reader.")); if (o.style) e.className = `s${o.style}`; if (o.hide) e.setAttribute("aria-hidden", "true");
    const note = o.word ? P.words[o.word - 1] : ""; if (e.tagName === "IMG") { e.alt = note; photo(e, o.goes) } else if (note) e.setAttribute("aria-label", note);
    if (e.tagName === "A") { const g = P.goes[o.goes - 1]; if (g?.can === 0 && pages.includes(g.to)) { e.href = href(g.to); if (g.to === now) e.setAttribute("aria-current", "page"); e.addEventListener("click", v => { if (v.metaKey || v.ctrlKey || v.shiftKey || v.altKey || v.button) return; v.preventDefault(); go(g.to) }) } else if (g?.can && may(allow, g.can, g.to)) { e.href = g.to; if (g.can === CAN.download) e.download = "" } else console.warn("Blocked: not declared by this app:", g?.to) }
    for (const k of o.kids) e.append(make(k)); return e;
  };
  // Browsers fill blank parts of a page with a flat color instead of drawing them, and on some screens that color doesn't match the rest. An invisible layer makes them draw it all.
  const root = make(P.top); root.style.backgroundImage = "linear-gradient(#0000,#0000)";
  size(); return { root, size, title: P.title };
}

/* ---- 6. running a whole set ---------------------------------------------------------------- */
export async function run({ cover, key, into, base = "", hash = false, get = async f => { const r = await fetch(base + f); if (!r.ok) refuse("Part of this site didn't load."); return numbers(await r.arrayBuffer()) } }) {
  const trusted = await readKey(key), about = describe(await accept(await get(cover), { key: trusted })), kept = new Map();
  const part = o => { if (!kept.has(o.file)) { const p = get(o.file).then(px => accept(px, { hash: o.hash })); p.catch(() => kept.delete(o.file)); kept.set(o.file, p) } return kept.get(o.file) };
  const of = k => about.set.filter(o => o.kind === k), shadow = into.shadowRoot ?? into.attachShadow({ mode: "open" }), sheet = new CSSStyleSheet(), urls = new Map(); shadow.adoptedStyleSheets = [sheet];
  const fonts = Promise.all(of(SECTION.font).map(async (o, i) => { const f = (await part(o))[SECTION.font][0], r = new Bytes(f), weight = r.u16(), fall = r.str(), name = `app-font-${i}`; try { document.fonts.add(await new FontFace(name, r.take(f.length - r.p).slice().buffer, { weight: String(weight) }).load()) } catch { } return `${name},${fall}` }));
  const photo = async (img, i) => { const o = of(SECTION.photo)[i - 1]; if (!o) return; try { if (!urls.has(o.file)) { const f = (await part(o))[SECTION.photo][0], r = new Bytes(f), type = ["image/webp", "image/jpeg", "image/png"][r.u8()] ?? refuse("Unknown photo type."); urls.set(o.file, URL.createObjectURL(new Blob([r.take(f.length - 1)], { type }))) } img.src = urls.get(o.file) } catch (e) { console.warn(e.message) } };
  const here = () => { const p = hash ? "/" + location.hash.slice(1) : location.pathname.replace(/(.)\/$/, "$1"); return of(SECTION.page).find(o => o.name === p) ?? of(SECTION.page)[0] }, href = to => hash ? "#" + to.slice(1) : to;
  let live = null, turn = 0, wait;
  const show = async () => { const mine = ++turn, at = here(), [got, f] = await Promise.all([part(at), fonts]); if (mine !== turn) return; live = build(openPage(got[SECTION.page][0]), { sheet, fonts: f, allow: about.allow, pages: of(SECTION.page).map(o => o.name), now: at.name, href, go, photo }); shadow.replaceChildren(live.root); document.title = live.title || about.title };
  history.scrollRestoration = "manual";
  const go = async to => { clearTimeout(wait); history.replaceState({ y: scrollY }, ""); history.pushState(null, "", href(to)); await show(); scrollTo(0, 0); live.root.tabIndex = -1; live.root.style.outline = "none"; live.root.focus({ preventScroll: true }) };
  addEventListener("popstate", async e => { clearTimeout(wait); await show(); scrollTo(0, e.state?.y ?? 0) }); addEventListener("resize", () => live?.size()); addEventListener("scroll", () => { clearTimeout(wait); wait = setTimeout(() => history.replaceState({ y: scrollY }, ""), 200) }, { passive: true });
  const y = history.state?.y; await show(); if (y) scrollTo(0, y); return about;
}
export const problem = e => e instanceof Refused ? e.message : "This image couldn't be read.";
