// npm run press   (or: node press/site/build.mjs <key file> <out folder> [--preview https://ltda.studio])
// Presses the site into signed images, and writes the small page that carries the reader to visitors.
import { mkdirSync, writeFileSync, copyFileSync, readFileSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url"; import { createHash } from "node:crypto";
import * as P from "../press.mjs"; import * as S from "./site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), [, , keyFile, out, , origin = ""] = process.argv, k = P.key(keyFile), full = u => origin && u.startsWith("/") ? origin + u : u, base = origin ? "" : "/app/";
const have = new Set(JSON.parse(readFileSync(join(here, "fonts/letters.json")))), need = new Set(), look = o => typeof o === "string" ? [...o].forEach(c => have.has(c) || need.add(c)) : (o.in ?? []).forEach(look); S.pages.forEach(p => look(p.top));
if (need.size) console.warn(`New letters not in the site's fonts yet: ${[...need].join(" ")}. Run fonts.py to add them.`);
mkdirSync(out, { recursive: true }); const made = [], names = [...S.fonts.map(f => f.name), "sans"];
const put = (kind, name, file, data) => { const b = P.image({ [kind]: data }), f = P.png(b); writeFileSync(join(out, file), f); made.push({ kind, name, file, hash: P.hash(b), size: f.length, px: `${f.w}x${f.h}` }) };
const fix = o => typeof o === "string" ? o : { ...o, ...(o.to && o.to[0] !== "page" ? { to: [o.to[0], full(o.to[1])] } : {}), ...(o.in ? { in: o.in.map(fix) } : {}) };
for (const p of S.pages) put("page", p.path, (p.path.slice(1) || "home") + ".png", P.page({ ...p, top: fix(p.top) }, names));
for (const f of S.fonts) put("font", f.name, `font-${f.name}.png`, P.font(join(here, f.file), f.weight, f.fallback));
for (const p of S.photos) put("photo", p, `photo-${p}.png`, P.photo(join(here, "photos", p + ".webp")));
const c = P.image({ about: P.about(S.title, S.release), allow: P.allow(S.allow.map(([a, b]) => [a, full(b)])), set: P.set(made) }, k.key), f = P.png(c); writeFileSync(join(out, "site.png"), f);

const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), plain = o => typeof o === "string" ? esc(o) : o.tag === "br" ? " " : o.tag === "img" || o.hide ? "" : `<${o.tag}${o.to ? ` href="${esc(o.to[1])}"` : ""}>${(o.in ?? []).map(plain).join("")}</${o.tag}>`;
const css = "html,body{margin:0;background:#0a0a0a;color:#ededed;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}a{color:inherit}#say,noscript{display:block;font:16px/1.5 system-ui,sans-serif;padding:24px}#say[hidden]{display:none}", sha = createHash("sha256").update(css).digest("base64");
writeFileSync(join(out, "index.html"), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
${origin ? "" : `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' blob:; style-src 'sha256-${sha}'; base-uri 'none'; form-action 'none'">
`}<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(origin ? "ltda.studio from images" : S.title)}</title>${origin ? '\n<meta name="claude:search" content="A preview of a personal studio website, a home page and a projects page, drawn entirely from small signed images instead of HTML. Dark page, very large white name, serif text, three game screenshots with links.">' : ""}<meta name="description" content="${esc(S.description)}">
<link rel="icon" href="/favicon.ico">
${["site.png", ...S.fonts.map(f => `font-${f.name}.png`)].map(f => `<link rel="preload" as="fetch" crossorigin href="${base}${f}">`).join("\n")}
<style>${css}</style></head>
<body><div id="app"></div><p id="say" hidden></p>
<noscript>${S.pages.map(p => plain(p.top)).join("\n")}</noscript>
<script type="module" src="${base}start.js"></script></body></html>
`);
writeFileSync(join(out, "start.js"), `import { run, problem } from "./reader.js";
const KEY = "${k.open}"; // public half of the signing key
run({ cover: "site.png", key: KEY, base: "${base}", hash: ${!!origin}, into: document.getElementById("app") }).catch(e => { const s = document.getElementById("say"); s.hidden = false; s.textContent = problem(e) });
`);
copyFileSync(join(here, "../reader.js"), join(out, "reader.js"));
console.table([{ kind: "cover", file: "site.png", size: f.length, px: `${f.w}x${f.h}` }, ...made].map(({ kind, file, size, px }) => ({ kind, file, bytes: size, pixels: px })));
