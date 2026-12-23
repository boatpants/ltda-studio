// npm run press: fingerprints every layer of public/site.nit, signs its cover, and writes the near-empty pages that carry the transposer.
import { writeFileSync, readFileSync, existsSync } from "node:fs"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
import { createHash, generateKeyPairSync, createPrivateKey, createPublicKey } from "node:crypto";
import * as N from "./nit.mjs"; import { may, CAN } from "../public/transposer.js";

export async function press(dir, keyFile, { preview = false } = {}) {
  if (!existsSync(keyFile)) { writeFileSync(keyFile, generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 }); console.log(`Made your signing key: ${keyFile}\nBack it up somewhere safe. Never commit it or send it to anyone.\n`) }
  const key = createPrivateKey(readFileSync(keyFile)), open = createPublicKey(key).export({ type: "spki", format: "der" }).subarray(-65).toString("base64"), at = f => join(dir, f);
  const nit = await N.open(at("site.nit")), rules = nit.allow.map(([can, what]) => ({ can: CAN[can], what })), pages = nit.layers.filter(l => l.kind === "page").map(l => ({ name: l.name, ...l.data })), changed = N.changed(nit);
  // everything a page links to has to be on the cover's list, or visitors would get a dead link
  const links = o => typeof o === "string" ? [] : [...(o.to ? [o.to] : []), ...(o.in ?? []).flatMap(links)];
  for (const p of pages) for (const [can, to] of links(p.top)) if (can === "page" ? !pages.some(q => q.name === to) : !may(rules, CAN[can], to)) throw Error(`${p.name} links to ${to}, and the cover doesn't allow that.`);
  if (changed.length) nit.release++;
  N.save(at("site.nit"), nit, key);

  const base = preview ? "" : "/", esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const plain = o => typeof o === "string" ? esc(o) : o.tag === "br" ? " " : o.tag === "img" || o.hide ? "" : `<${o.tag}${o.to ? ` href="${esc(o.to[1])}"` : ""}>${(o.in ?? []).map(plain).join(o.tag === "nav" ? " " : "")}</${o.tag}>`;
  const css = "html,body{margin:0;background:#0a0a0a;color:#ededed;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}a{color:inherit}#say,noscript{display:block;font:16px/1.5 system-ui,sans-serif;padding:24px}#say[hidden]{display:none}", sha = createHash("sha256").update(css).digest("base64");
  const shell = p => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
${preview ? "" : `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' blob:; style-src 'sha256-${sha}'; base-uri 'none'; form-action 'none'">
`}<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(preview ? preview.title : p.title)}</title>${preview ? `\n<meta name="claude:search" content="${esc(preview.search)}">` : `
<link rel="icon" href="/favicon.ico">`}
<meta name="description" content="${esc(nit.description)}">
<link rel="preload" as="fetch" crossorigin href="${base}site.nit">
<link rel="modulepreload" href="${base}transposer.js">
<style>${css}</style></head>
<body><div id="app"></div><p id="say" hidden></p>
<noscript>${plain(p.top)}</noscript>
<script type="module" src="${base}start.js"></script></body></html>
`;
  for (const p of preview ? pages.slice(0, 1) : pages) writeFileSync(at((p.name.slice(1) || "index") + ".html"), shell(p));
  if (!preview) writeFileSync(at("404.html"), shell(pages[0])); // an address that doesn't exist shows the home page
  writeFileSync(at("start.js"), `import { run, problem } from "./transposer.js";
const KEY = "${open}"; // public half of the signing key
const say = e => { const s = document.getElementById("say"); s.hidden = false; s.textContent = problem(e) };
run({ nit: "${base}site.nit", key: KEY, hash: ${!!preview}, into: document.getElementById("app"), say }).catch(say);
`);
  return { nit, pages, changed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = fileURLToPath(new URL(".", import.meta.url)), { nit, pages, changed } = await press(join(here, "../public"), join(here, "key.pem"));
  console.log(`Signed release ${nit.release}: ${pages.map(p => p.name).join("  ")}\nChanged since it was last signed: ${changed.join(", ") || "nothing"}\nThe site may:`);
  for (const [can, what] of nit.allow) console.log(`  ${can} ${what}`);
}
