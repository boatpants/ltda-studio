// ltda.studio, as decisions. This is the only file to change when the site changes.
export const title = "Alex Ivy-Townley", release = 1, description = "Full stack software engineer, musician, and theoretical physics researcher.";
export const fonts = [{ name: "title", file: "fonts/title.woff2", weight: 800, fallback: "system-ui,sans-serif" }, { name: "body", file: "fonts/body.woff2", weight: 400, fallback: "Georgia,serif" }];
const RESUME = "/alex-ivy-townley-full-stack-engineer-resume.pdf";
// everything the site is allowed to do. The reader refuses anything else.
export const allow = [["open", "https://versevsverse.app/"], ["open", "/games/"], ["download", RESUME]];

const ink = "#ededed", ground = "#0a0a0a", edge = "rgba(237,237,237,.3)";
const heading = { "font-family": "title", "font-weight": 800, "line-height": .82, "letter-spacing": -.035, "text-transform": "uppercase" };
const small = { "letter-spacing": .08, "text-transform": "uppercase" };
const screen = { "min-height": 100, padding: "$pad", "background-color": ground, color: ink, "font-size": 16, "line-height": 1.6 };
const pad = { min: 24, vw: 6, max: 112 };
const arrow = c => ({ tag: "span", hide: true, in: [c] });

const home = {
  path: "/", title,
  signals: { pad, gap: { below: 760, small: 40, large: { min: 32, vw: 6, max: 120 } }, name: { below: 760, small: { vw: 11.5 }, large: { min: 44, vw: 6.4, max: 124 } }, blurb: { min: 16, vw: 1.35, max: 21 }, side: { below: 760, small: 400, large: 34 }, narrow: { below: 760, small: 1, large: 0 } },
  styles: {
    page: { ...screen, "font-family": "sans", display: "flex", "flex-direction": ["$narrow", "row", "column"], "justify-content": ["$narrow", "space-between", "center"], "align-items": ["$narrow", "center", "stretch"], gap: "$gap" },
    name: { ...heading, "font-size": "$name", "white-space": "nowrap", "flex-shrink": 0 },
    side: { "width%": 100, "max-width": "$side", "min-width": 0 },
    about: { "font-family": "body", "max-width": 34 },
    blurb: { "font-size": "$blurb", "line-height": 1.55, color: "#bdbdbd" },
    links: { display: "flex", "flex-direction": "column", "align-items": "flex-start", gap: 12, "margin-top": 36 },
    link: { ...small, display: "inline-flex", gap: 10, "font-size": 14, "border-bottom-width": 1, "border-color": edge, "padding-bottom": 3, fade: .15, hover: { "border-color": ink } }
  },
  top: { tag: "main", style: "page", in: [
    { tag: "h1", style: "name", in: ["Alex", { tag: "br" }, "Ivy-Townley"] },
    { tag: "div", style: "side", in: [{ tag: "div", style: "about", in: [
      { tag: "p", style: "blurb", in: ["i\u2019m a full stack software engineer, career musician, theoretical physics researcher, serial hobbyist, i\u2019m an adept learner and am excited by projects that improve the lives of other humans and challenge me to push beyond my current skillset."] },
      { tag: "nav", style: "links", in: [
        { tag: "a", style: "link", to: ["page", "/projects"], in: ["Projects ", arrow("\u2192")] },
        { tag: "a", style: "link", to: ["download", RESUME], in: ["Download résumé ", arrow("\u2193")] }] }] }] }] }
};

const PROJECTS = [
  { name: "Verse vs Verse", to: "https://versevsverse.app", photo: "verse-vs-verse", about: "A multiplayer freestyle rap battle game. Rap over a beat, land on the rhyming words, and battle your friends online.", tech: ["React, TypeScript, Vite, Material UI", "Web Audio API, AudioWorklet, Tone.js, WebRTC", "Node.js WebSocket server on Railway", "Supabase: auth, Postgres, edge functions", "Stripe and Apple in-app purchases", "Twitch chat voting, PostHog analytics", "Vercel web, Electron desktop, Capacitor iOS with AdMob"] },
  { name: "Bubbles", to: "/games/bubbles", photo: "bubbles", about: "Pop bubbles alone or with up to 8 friends. Every bubble is simulated and drawn on your GPU.", tech: ["WebGPU with WGSL compute shaders", "Vanilla JavaScript, no framework", "Node.js WebSocket server on Railway", "Vercel"] },
  { name: "Nova Override", to: "/games/nova-override", photo: "nova-override", about: "A space shooter for up to 8 pilots. Start the waves together and fight them across a map that wraps at its edges.", tech: ["HTML canvas, vanilla JavaScript, jQuery", "Node.js WebSocket server on Railway", "Vercel"] }
];
export const photos = PROJECTS.map(p => p.photo);
const projects = {
  path: "/projects", title: "Projects · Alex Ivy-Townley",
  signals: { pad, title: { min: 44, vw: 6.4, max: 124 }, under: { min: 32, vw: 5, max: 64 }, gap: { min: 24, vw: 3, max: 40 } },
  styles: {
    page: { ...screen, "font-family": "body" },
    home: { ...small, "font-size": 13, color: "#8a8a8a", hover: { color: ink } },
    title: { ...heading, "font-size": "$title", "margin-top": 28, "margin-bottom": "$under" },
    grid: { display: "grid", columns: 300, gap: "$gap" },
    card: { display: "block" },
    shot: { display: "block", "width%": 100, "aspect-ratio": 1.6, "object-fit": "cover", "border-width": 1, "border-color": "rgba(237,237,237,.12)", fade: .15, "link hover": { "border-color": "rgba(237,237,237,.5)" } },
    name: { ...small, display: "flex", "justify-content": "space-between", "margin-top": 16, "margin-bottom": 6, "font-size": 14 },
    about: { "font-size": 14, "line-height": 1.5, color: "#9a9a9a" },
    tech: { display: "flex", "flex-direction": "column", gap: 4, "margin-top": 14, "font-size": 12, "line-height": 1.45, color: "#868686" },
    item: { position: "relative", "padding-left": 14 },
    dot: { position: "absolute", left: 2, top: .62, width: 4, height: 4, "border-radius": 2, "background-color": "#868686" }
  },
  top: { tag: "main", style: "page", in: [
    { tag: "a", style: "home", to: ["page", "/"], in: ["\u2190 Alex Ivy-Townley"] },
    { tag: "h1", style: "title", in: ["Projects"] },
    { tag: "ul", style: "grid", in: PROJECTS.map((p, i) => ({ tag: "li", in: [{ tag: "a", style: "card", to: ["open", p.to], in: [
      { tag: "img", style: "shot", photo: i + 1, note: `${p.name} screenshot` },
      { tag: "p", style: "name", in: [p.name + " ", arrow("\u2192")] },
      { tag: "p", style: "about", in: [p.about] },
      { tag: "ul", style: "tech", note: "Built with", in: p.tech.map(t => ({ tag: "li", style: "item", in: [{ tag: "span", style: "dot", hide: true }, t] })) }] }] })) }] }
};
export const pages = [home, projects];
