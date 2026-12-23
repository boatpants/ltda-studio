# ltda.studio

The site is the images in `public/`. There is no framework and nothing to install.

| | |
| --- | --- |
| `home.png` `projects.png` `contact.png` | the pages: words, styles, layout, links |
| `font-*.png` `photo-*.png` | the fonts and screenshots |
| `site.png` | the cover: what the site may do, a fingerprint of every other image, and the signature |
| `reader.js` | runs the images. It knows nothing about this site |
| `*.html` `start.js` | near-empty pages that carry the reader to visitors. Written by `npm run press`, so don't edit them |

## Commands

    npm run dev      see it at http://localhost:3000
    npm run press    sign the images after any change

The first `press` makes your signing key at `press/key.pem`. Git ignores it. Back it up somewhere safe, and never commit it, paste it or send it to anyone. Whoever has it can sign as you.

`press` prints which images changed and everything the site is allowed to do. Read that before you push.

## Changing the site

The images are the source. A tool opens one, changes it and writes it back: see [press/FORMAT.md](press/FORMAT.md).

Games at `/games/...` come from the boatfred project, through `vercel.json`.
