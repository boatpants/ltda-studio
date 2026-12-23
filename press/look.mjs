// npm run look: saves public/site.nit as look.png, so you can see it
import { readFileSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url"; import { png } from "./nit.mjs";
const at = f => fileURLToPath(new URL("../" + f, import.meta.url)), p = png(readFileSync(process.argv[2] ?? at("public/site.nit"))); writeFileSync(at("look.png"), p); console.log(`look.png is ${p.w} by ${p.h} pixels`);
