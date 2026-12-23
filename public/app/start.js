import { run, problem } from "./reader.js";
const KEY = "BFMEOugRuwzl82iL2pIq86ZYUXIX4p6v4ZzNnAT5RUt5jN4KHd8Y3iSW9uu46MoyVNpea6RU8HIRTqt90zu2Rk0="; // public half of the signing key
run({ cover: "site.png", key: KEY, base: "/app/", hash: false, into: document.getElementById("app") }).catch(e => { const s = document.getElementById("say"); s.hidden = false; s.textContent = problem(e) });
