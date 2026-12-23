// npm run dev: shows the site at http://localhost:3000
import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { fileURLToPath } from "node:url"; import { extname, join, normalize } from "node:path";
const dir = fileURLToPath(new URL("../public/", import.meta.url)), port = process.env.PORT ?? 3000, TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".nit": "image/x-nit", ".ico": "image/x-icon", ".pdf": "application/pdf" };
createServer(async (q, s) => {
  let path; try { path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)) } catch { s.writeHead(400).end(); return }
  if (path.startsWith("/games/")) return s.writeHead(307, { location: "https://ltda.studio" + path }).end();
  if (path.length > 1 && path.endsWith("/")) return s.writeHead(308, { location: path.slice(0, -1) }).end();
  const file = path === "/" ? "index.html" : extname(path) ? path : path + ".html", send = (code, f, b) => s.writeHead(code, { "content-type": TYPE[extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }).end(b);
  try { send(200, file, await readFile(join(dir, file))) } catch { send(404, "404.html", await readFile(join(dir, "404.html"))) }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));
