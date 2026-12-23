# ltda.studio

The whole site is one picture: `public/site.nit`. There is no framework and nothing to install.

| | |
| --- | --- |
| `site.nit` | the pages, fonts and screenshots, stacked in layers under a signed cover |
| `transposer.js` | turns any nit into a running app. It knows nothing about this site |
| `*.html` `start.js` | near-empty pages that carry the transposer to visitors. Written by `npm run press`, so don't edit them |

## Commands

    npm run dev      see it at http://localhost:3000
    npm run press    sign the nit after any change
    npm run look     save the nit as look.png, to see the picture itself

The first `press` makes your signing key at `press/key.pem`. Git ignores it. Back it up somewhere safe, and never commit it, paste it or send it to anyone. Whoever has it can sign as you.

`press` prints which layers changed and everything the site is allowed to do. Read that before you push.

## Changing the site

The nit is the source. A tool opens it, changes it and writes it back: see [press/FORMAT.md](press/FORMAT.md).

Games at `/games/...` come from the boatfred project, through `vercel.json`.
