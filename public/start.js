import { run, problem } from "./transposer.js";
const KEY = "BNtTfRneyav5yTye5IFEuxfUnN5hLIxkGdSBtNbgJofdCGSgvP+szKKJMjBRn479kjdToCirC02XH/X2D8DD5VM="; // public half of the signing key
const say = e => { const s = document.getElementById("say"); s.hidden = false; s.textContent = problem(e) };
run({ nit: "/site.nit", key: KEY, hash: false, into: document.getElementById("app"), say }).catch(say);
