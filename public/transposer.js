// The transposer. It turns a .nit image into a running app. It never does anything the nit's signer didn't declare.
// A nit is a picture: three numbers per pixel, read left to right, top to bottom. Its first pixel is always N, I, T.
const text = new TextDecoder(), hexOf = b => [...b].map(v => v.toString(16).padStart(2, "0")).join("");
export const KIND = { screen: 4, page: 5, font: 6, photo: 7 }, CAN = { open: 1, download: 2, time: 3 };
class Refused extends Error {} class Cut extends Error {}
const refuse = why => { throw new Refused(why) }, CHANGED = "This was changed after it was signed, so it won't run.", BROKEN = "This nit is damaged.";

/* ---- 1. taking a nit in, layer by layer --------------------------------------------------- */
export class Bytes {
  constructor(b) { this.b = b; this.p = 0 }
  take(n) { if (n < 0 || this.p + n > this.b.length) refuse(BROKEN); return this.b.subarray(this.p, this.p += n) }
  u8() { return this.take(1)[0] } u16() { const t = this.take(2); return t[0] << 8 | t[1] } u24() { const t = this.take(3); return t[0] << 16 | t[1] << 8 | t[2] }
  i24() { const v = this.u24(); return v > 0x7fffff ? v - 0x1000000 : v } str() { return text.decode(this.take(this.u16())) }
  list(f, n = this.u8()) { return Array.from({ length: n }, () => f(this)) }
}
export const readKey = b64 => crypto.subtle.importKey("raw", Uint8Array.from(atob(b64), c => c.charCodeAt(0)), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
// The cover: what it's called, what it may do, and the size and fingerprint of every layer below it.
export function readCover(b) {
  const r = new Bytes(b), c = { title: r.str(), release: r.u16(), description: r.str(), allow: r.list(r => ({ can: r.u8(), what: r.str() })), layers: r.list(r => ({ kind: r.u8(), name: r.str(), size: r.u24(), full: r.u24(), hash: hexOf(r.take(32)) }), r.u16()) };
  if (r.p !== b.length) refuse(BROKEN); return c;
}
export async function unpack(b, full) {
  if (!full) return b; const out = new Uint8Array(full), from = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(); let at = 0;
  for (let s; !(s = await from.read()).done; at += s.value.length) { if (at + s.value.length > full) { from.cancel(); refuse(BROKEN) } out.set(s.value, at) }
  return at === full ? out : refuse(BROKEN);
}
// Resolves as soon as the cover's signature checks out. Each layer's "data" resolves once that layer has arrived and matches its fingerprint. One bad layer stops the whole nit.
export async function take(source, key) {
  const from = (source instanceof Uint8Array ? new Blob([source]).stream() : source).getReader(); let b = new Uint8Array(2048), have = 0;
  const room = n => { if (n > b.length) { const a = new Uint8Array(n); a.set(b.subarray(0, have)); b = a } }, until = async n => { while (have < n) { const { done, value } = await from.read(); if (done) return false; room(Math.max(have + value.length, n)); b.set(value, have); have += value.length } return true };
  try {
    if (!await until(7)) refuse("This isn't a nit."); if (text.decode(b.subarray(0, 3)) !== "NIT") refuse("This isn't a nit."); if (b[3] !== 1) refuse(`This nit needs a newer transposer (version ${b[3]}).`);
    const end = 7 + (b[4] << 16 | b[5] << 8 | b[6]); if (end > 1e6) refuse(BROKEN); if (!await until(end + 64)) throw new Cut();
    if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b.slice(end, end + 64), b.slice(0, end))) refuse("The signature doesn't match. This was changed, or someone else made it.");
    const cover = readCover(b.slice(7, end)), total = cover.layers.reduce((a, l) => a + l.size, end + 64); if (total > 64e6) refuse("This nit is too large.");
    for (const l of cover.layers) { l.data = new Promise((ok, no) => { l.ok = ok; l.no = no }); l.data.catch(() => { }) }
    cover.whole = (async () => {
      try {
        room(total); let at = end + 64;
        for (const l of cover.layers) {
          if (!await until(at + l.size)) throw new Cut(); const got = b.slice(at, at += l.size);
          if (hexOf(new Uint8Array(await crypto.subtle.digest("SHA-256", got))) !== l.hash) refuse(CHANGED); l.ok(await unpack(got, l.full));
        }
        if (have > total || await until(total + 1)) refuse(CHANGED); return b.slice(0, total);
      } catch (e) { from.cancel().catch(() => { }); cover.layers.forEach(l => l.no(e)); throw e }
    })(); cover.whole.catch(() => { });
    return cover;
  } catch (e) { from.cancel().catch(() => { }); throw e }
}
// What a nit looks like: as square as it can be. bitmap() holds the same pixels as a BMP, which every browser can show.
export function picture(b) { const n = Math.ceil(b.length / 3), w = Math.ceil(Math.sqrt(n)); return { w, h: Math.ceil(n / w) } }
export function bitmap(b) {
  const { w, h } = picture(b), row = w * 3 + 3 & ~3, out = new Uint8Array(54 + row * h), v = new DataView(out.buffer);
  out.set([66, 77]); v.setUint32(2, out.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true);
  for (let i = 0; i < b.length; i++) { const p = i / 3 | 0; out[54 + (h - 1 - (p / w | 0)) * row + p % w * 3 + 2 - i % 3] = b[i] }
  return new Blob([out], { type: "image/bmp" });
}
export const SELF = 255; // the photo number that means "this nit itself"

/* ---- 2. what it may do -------------------------------------------------------------------- */
// Not on the list means no. A rule ending in / covers everything under it; anything else must match exactly.
export function may(allow, can, what = "") {
  if (can === CAN.time) return allow.some(a => a.can === can);
  let u; try { u = new URL(what, "https://here.invalid") } catch { return false }
  if (u.protocol === "mailto:" || u.protocol === "tel:") return can === CAN.open && allow.some(a => a.can === can && a.what === what);
  if (u.protocol !== "https:" || u.username || u.password) return false;
  return allow.some(a => { if (a.can !== can) return false; const r = new URL(a.what, "https://here.invalid"); return r.origin === u.origin && (r.pathname.endsWith("/") && r.pathname.length > 1 ? u.pathname.startsWith(r.pathname) : u.pathname === r.pathname) });
}

/* ---- 3. the math: numbers in, multiply and add, numbers out ------------------------------- */
const flow = (layers, x) => (layers.forEach(([m, r, c], q) => { const y = new Float64Array(c); for (let i = 0; i < r; i++) { const v = i < r - 1 ? x[i] : 1; if (v) for (let j = 0; j < c; j++) y[j] += v * m[i * c + j] } x = q < layers.length - 1 ? y.map(v => v > 0 ? v : 0) : y }), x);

/* ---- 4. screen apps: the image draws every pixel ----------------------------------------- */
const on = (b, k) => b[k >> 3] >> (7 - k % 8) & 1, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1];
export function openScreen(b) {
  const r = new Bytes(b), W = r.u8(), H = r.u8(), tick = r.u8() * 10, size = r.u8(), kind = r.u8(), pal = r.list(r => `rgb(${r.take(3)})`);
  const grid = () => { const L = r.u8(); if (L < 1 || L > 6) refuse(BROKEN); const n = r.take(L + 1), s = r.u8(); return Array.from({ length: L }, (_, i) => { const a = n[i] + 1, c = n[i + 1]; return [Float64Array.from(r.take(a * c), v => (v - 128) / s), a, c] }) };
  if (W < 8 || H < 8) refuse(BROKEN);
  const A = { W, H, tick, size, kind, pal, touch: grid(), main: grid() };
  if (!kind) { A.wire = r.take(A.main[0][1] - 1); A.map = []; while (A.map.length < 1200) { const v = r.u8(), n = r.u8(); if (!n) refuse(BROKEN); for (let k = 0; k < n; k++) A.map.push(v) } }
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

/* ---- 5. pages: the image lists words, links and styles, and real page elements are made from them ---- */
export const TAG = ["", "main", "h1", "h2", "p", "nav", "a", "ul", "li", "img", "span", "br", "div"], EASE = "ease";
export const PICK = {
  display: ["block", "flex", "grid", "inline-flex", "inline-block", "none"], "flex-direction": ["row", "column"], "align-items": ["stretch", "center", "flex-start"], "justify-content": ["flex-start", "center", "space-between"],
  "text-transform": ["none", "uppercase"], "white-space": ["normal", "nowrap"], position: ["static", "relative", "absolute"], "object-fit": ["fill", "cover"], "flex-wrap": ["nowrap", "wrap"], "image-rendering": ["auto", "pixelated"]
};
// number: the property's id in the format. Only ever add to the end.
export const PROP = [["display", "pick"], ["flex-direction", "pick"], ["align-items", "pick"], ["justify-content", "pick"], ["text-transform", "pick"], ["white-space", "pick"], ["position", "pick"], ["object-fit", "pick"],
["gap", "px"], ["padding", "px"], ["padding-left", "px"], ["padding-bottom", "px"], ["margin-top", "px"], ["margin-bottom", "px"], ["left", "px"], ["width", "px"], ["height", "px"], ["border-width", "px"], ["border-bottom-width", "px"], ["border-radius", "px"], ["font-size", "px"],
["width", "%"], ["min-height", "svh"], ["flex-basis", "ch"], ["max-width", "ch"], ["top", "em"], ["letter-spacing", "em"], ["line-height", ""], ["font-weight", ""], ["flex-shrink", ""], ["aspect-ratio", ""],
["color", "color"], ["background-color", "color"], ["border-color", "color"], ["font-family", "font"], ["grid-template-columns", "columns"], ["transition", "fade"], ["min-width", "px"], ["flex-wrap", "pick"], ["row-gap", "px"], ["image-rendering", "pick"]];
function openPage(b) {
  const r = new Bytes(b), P = { title: r.str(), colors: r.list(r => { const t = r.take(4); return `rgb(${t[0]} ${t[1]} ${t[2]} / ${t[3] / 255})` }) };
  const L = r.u8(), n = [...r.take(L + 1)]; P.layout = Array.from({ length: L }, (_, i) => { const a = n[i] + 1, c = n[i + 1]; return [Float64Array.from({ length: a * c }, () => r.i24() / 1000), a, c] });
  P.words = r.list(r => r.str(), r.u16()); P.goes = r.list(r => ({ can: r.u8(), to: r.str() }));
  P.styles = r.list(r => ({ id: r.u8(), when: r.u8(), set: r.list(r => [r.u8(), r.u8(), r.i24()]) }));
  let left = 2000; const node = deep => { if (--left < 0 || deep > 40) refuse(BROKEN); const [tag, style, goes, hide] = r.take(4), word = r.u16(), kids = r.u8(); return { tag, style, goes, hide, word, kids: Array.from({ length: kids }, () => node(deep + 1)) } };
  P.top = node(0); return P;
}
const value = (P, [prop, how, v], fonts) => {
  const [name, unit] = PROP[prop] ?? refuse("This nit needs a newer transposer."), opts = PICK[name];
  if (unit === "pick") return how === 4 ? null : opts[v / 1000] ?? opts[0];
  if (unit === "color") return P.colors[v / 1000]; if (unit === "font") return fonts[v / 1000] ?? "sans-serif";
  const x = how === 1 ? unit === "px" || unit === "columns" ? `var(--n${v / 1000})` : `calc(var(--u${v / 1000}) * 1${unit})` : unit === "columns" || unit === "fade" ? v / 1000 : v / 1000 + unit;
  return unit === "columns" ? `repeat(auto-fill,minmax(min(100%,${how === 1 ? x : x + "px"}),1fr))` : unit === "fade" ? `color ${x}s ${EASE},border-color ${x}s ${EASE}` : x;
};
const RESET = `:host{all:initial;display:block}*{box-sizing:border-box;margin:0;padding:0;border:0 solid;font:inherit;letter-spacing:inherit;color:inherit;text-decoration:none;list-style:none}img{display:block;max-width:100%}a{-webkit-tap-highlight-color:transparent}:focus-visible{outline:2px solid currentColor;outline-offset:4px}`;
function build(P, { sheet, fonts, allow, pages, now, href, go, photo }) {
  sheet.replaceSync(RESET); const picks = [];
  for (const s of P.styles) {
    const me = `.s${s.id}`, sel = [me, `${me}:hover`, `a:hover ${me}`, `${me}[aria-current]`][s.when] ?? refuse("This nit needs a newer transposer."); let css = "";
    for (const d of s.set) { const name = PROP[d[0]]?.[0]; if (d[1] === 4) { const v = d[2]; picks.push([sel, name, v >> 16, v >> 8 & 255, v & 255]) } else css += `${name}:${value(P, d, fonts)};` }
    const rule = `${sel}{${css}}`; sheet.insertRule(s.when === 1 || s.when === 2 ? `@media(hover:hover){${rule}}` : rule, sheet.cssRules.length);
  }
  const vars = sheet.insertRule(":host{}", sheet.cssRules.length), switches = picks.map(([sel]) => sheet.insertRule(`${sel}{}`, sheet.cssRules.length));
  const size = () => { const n = flow(P.layout, [innerWidth / 100, innerHeight / 100]); n.forEach((v, i) => { const s = sheet.cssRules[vars].style; s.setProperty(`--n${i}`, v.toFixed(3) + "px"); s.setProperty(`--u${i}`, v.toFixed(3)) }); picks.forEach(([, name, sig, a, b], i) => sheet.cssRules[switches[i]].style.setProperty(name, PICK[name][n[sig] > .5 ? b : a])) };
  const make = o => {
    if (!o.tag) return document.createTextNode(P.words[o.word - 1] ?? "");
    const e = document.createElement(TAG[o.tag] ?? refuse("This nit needs a newer transposer.")); if (o.style) e.className = `s${o.style}`; if (o.hide) e.setAttribute("aria-hidden", "true");
    const note = o.word ? P.words[o.word - 1] : ""; if (e.tagName === "IMG") { e.alt = note; photo(e, o.goes) } else if (note) e.setAttribute("aria-label", note);
    if (e.tagName === "A") { const g = P.goes[o.goes - 1]; if (g?.can === 0 && pages.includes(g.to)) { e.href = href(g.to); if (g.to === now) e.setAttribute("aria-current", "page"); e.addEventListener("click", v => { if (v.metaKey || v.ctrlKey || v.shiftKey || v.altKey || v.button) return; v.preventDefault(); go(g.to) }) } else if (g?.can && may(allow, g.can, g.to)) { e.href = g.to; if (g.can === CAN.download) e.download = "" } else console.warn("Blocked: not declared by this app:", g?.to) }
    for (const k of o.kids) e.append(make(k)); return e;
  };
  // Browsers fill blank parts of a page with a flat color instead of drawing them, and on some screens that color doesn't match the rest. An invisible layer makes them draw it all.
  const root = make(P.top); root.style.backgroundImage = "linear-gradient(#0000,#0000)";
  size(); return { root, size, title: P.title };
}

/* ---- 6. running a nit --------------------------------------------------------------------- */
export async function run({ nit, key, into, hash = false, say }) {
  const res = await fetch(nit); if (!res.ok) throw new Cut(); const app = await take(res.body, await readKey(key)), of = k => app.layers.filter(l => l.kind === k);
  const shadow = into.shadowRoot ?? into.attachShadow({ mode: "open" }), sheet = new CSSStyleSheet(), urls = new Map(); shadow.adoptedStyleSheets = [sheet]; let live = null, turn = 0, wait, dead = false;
  const stop = e => { if (dead) return; dead = true; live?.stop?.(); shadow.replaceChildren(); say(e) }; app.whole.catch(e => { if (e instanceof Refused) stop(e) });
  if (!of(KIND.page).length) { // an app that draws its own screen
    const data = await (of(KIND.screen)[0] ?? refuse("There's nothing in this nit to run.")).data, c = document.createElement("canvas"); live = screen(c, data, app.allow); c.setAttribute("role", "img"); c.setAttribute("aria-label", app.title);
    sheet.replaceSync(`:host{display:block}canvas{display:block;margin:auto;width:min(100vw,100svh*${c.width / c.height})}`); shadow.replaceChildren(c); document.title = app.title; return app;
  }
  const fonts = Promise.all(of(KIND.font).map(async (l, i) => { const f = await l.data, r = new Bytes(f), weight = r.u16(), fall = r.str(), name = `app-font-${i}`; try { document.fonts.add(await new FontFace(name, r.take(f.length - r.p).slice().buffer, { weight: String(weight) }).load()) } catch { } return `${name},${fall}` })); fonts.catch(() => { });
  const photo = async (img, i) => { const l = i === SELF ? SELF : of(KIND.photo)[i - 1]; if (!l) return; try { if (l === SELF && !urls.has(l)) { const b = await app.whole; if (!urls.has(l)) urls.set(l, URL.createObjectURL(bitmap(b))) } if (!urls.has(l)) { const f = await l.data, type = ["image/webp", "image/jpeg", "image/png"][f[0]] ?? refuse(BROKEN); if (!urls.has(l)) urls.set(l, URL.createObjectURL(new Blob([f.subarray(1)], { type }))) } if (!dead) img.src = urls.get(l) } catch (e) { console.warn(problem(e)) } };
  const here = () => { const p = hash ? "/" + location.hash.slice(1) : location.pathname.replace(/(.)\/$/, "$1"); return of(KIND.page).find(l => l.name === p) ?? of(KIND.page)[0] }, href = to => hash ? "#" + to.slice(1) : to;
  const show = async () => { const mine = ++turn, at = here(), [data, f] = await Promise.all([at.data, fonts]); if (mine !== turn || dead) return; live = build(openPage(data), { sheet, fonts: f, allow: app.allow, pages: of(KIND.page).map(l => l.name), now: at.name, href, go, photo }); shadow.replaceChildren(live.root); document.title = live.title || app.title };
  history.scrollRestoration = "manual";
  const go = async to => { clearTimeout(wait); history.replaceState({ y: scrollY }, ""); history.pushState(null, "", href(to)); try { await show() } catch (e) { return stop(e) } if (dead) return; scrollTo(0, 0); live.root.tabIndex = -1; live.root.style.outline = "none"; live.root.focus({ preventScroll: true }) };
  addEventListener("popstate", async e => { clearTimeout(wait); try { await show() } catch (e) { return stop(e) } scrollTo(0, e.state?.y ?? 0) }); addEventListener("resize", () => live?.size()); addEventListener("scroll", () => { clearTimeout(wait); wait = setTimeout(() => history.replaceState({ y: scrollY }, ""), 200) }, { passive: true });
  const y = history.state?.y; await show(); if (y) scrollTo(0, y); return app;
}
export const problem = e => e instanceof Refused ? e.message : e instanceof Cut || e instanceof TypeError ? "Part of this didn't load. Try reloading the page." : "This nit couldn't be read.";
