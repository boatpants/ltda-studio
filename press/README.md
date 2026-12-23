# The site as images

`/` and `/projects` are drawn from the signed images in `public/app`. Every other page is still Next.js.

To change the site, edit `press/site/site.mjs`, then run:

    npm run press

The first run makes your signing key at `press/key.pem`. Git ignores it. Back it up somewhere safe, and never commit it, paste it or send it to anyone. Whoever has it can sign as you.

New letters need the fonts cut again. The build says when: see `press/site/fonts.py`.

To go back to the React versions, delete the two lines in `beforeFiles` in `next.config.ts`.

The format is in [FORMAT.md](FORMAT.md).
