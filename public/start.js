import { run, problem } from "./reader.js";
const KEY = "BNtTfRneyav5yTye5IFEuxfUnN5hLIxkGdSBtNbgJofdCGSgvP+szKKJMjBRn479kjdToCirC02XH/X2D8DD5VM="; // public half of the signing key
run({ cover: "site.png", key: KEY, base: "/", hash: false, into: document.getElementById("app") }).catch(e => { const s = document.getElementById("say"); s.hidden = false; s.textContent = problem(e) });
