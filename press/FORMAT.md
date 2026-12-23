# App images, version 0

An app image is an ordinary PNG (8-bit RGB, no transparency) whose colors are numbers. Read left to right, top to bottom, three numbers per pixel. Anything that changes a color breaks it: resizing, converting, photo filters.

## Container

| Bytes | Meaning |
| --- | --- |
| 3 | `APP` |
| 1 | version, `0` |
| 3 | total length, big-endian |
| rest | sections: 1 byte id, 3 bytes length, then the data |

Every number after the total length must be 0. A reader refuses versions it doesn't know.

| Id | Section | Holds |
| --- | --- | --- |
| 1 | about | title, release number, description |
| 2 | allow | what the app may do |
| 3 | set | the other images it uses: kind, name, file, SHA-256 |
| 4 | screen | a drawn app: memory, behavior, buttons, font |
| 5 | page | a page of a site: words, styles, layout, links |
| 6 | font | weight, fallback, WOFF2 file |
| 7 | photo | type, image file |
| 8 | signature | ECDSA P-256 with SHA-256 over everything before it, 64 bytes, always last |

## Trust

An image runs only if one of these is true:

1. The trusted key signed it.
2. An image that is already accepted lists its exact SHA-256 in `set`.

A site needs one signature, on the cover (`site.png`), and the cover vouches for the rest.

## Permissions

| Can | Means |
| --- | --- |
| 1 open | link to an address, an email or a phone number |
| 2 download | offer a file |
| 3 time | run without being pressed |

Anything not listed is refused. An address ending in `/` covers everything under it, and any other address must match exactly. Outside addresses must be https. Emails (`mailto:`) and phone numbers (`tel:`) always have to match exactly.

## What version 0 doesn't do

- On the web, the reader and the trusted key come from the same server as the images. Someone who takes over that server can replace all of them. The signature protects against that only when the reader is installed separately.
- The release number is recorded but not compared, so an old signed image still runs.
- There is no way to retire a stolen key.
- There is no repair data. One wrong number and the image is refused.

## Changing an image

`press/image.mjs` opens an image into plain values and writes it back. Opening and closing without a change gives the same bytes.

```js
import { open, save } from "./press/image.mjs";
const home = await open("public/home.png");     // { page: { title, sizes, styles, top } }
home.page.title = "Something else";
save("public/home.png", home);
```

- `top` is the page: `{ tag, style, to, note, photo, hide, in }`, with text as plain strings inside `in`. `to` is `["page", "/contact"]`, `["open", address]` or `["download", address]`.
- `styles` can carry `hover`, `link hover` and `here` (a link to the page you're on).
- `sizes` is the math that fits the page to the window. `"$0"` means its first result. A new page can give plain rules instead, such as `{ title: { min: 44, vw: 6.4, max: 124 } }`, and use `"$title"`.
- A new image has to be added to `set` in `public/site.png`, and a new address to `allow`.

Then `npm run press` fingerprints everything and signs the cover.
