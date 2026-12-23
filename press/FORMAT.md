# .nit, version 1

NIT stands for neural image transposition: an image is transposed into a running app.

A `.nit` file is a picture with nothing else in it. Every byte is a color value, three to a pixel, read left to right and top to bottom. The picture is as square as it can be: its width is the square root of the pixel count, rounded up. The first pixel of every nit is the color `78, 73, 84`, which is the letters N, I, T.

## The picture, top to bottom

| Bytes | Meaning |
| --- | --- |
| 3 | `NIT` |
| 1 | version, `1` |
| 3 | length of the cover, big-endian |
| | the cover |
| 64 | the signature: ECDSA P-256 with SHA-256 over everything above it |
| rest | the layers, one after another, in the order the cover lists them |

Nothing may come after the last layer.

**The cover** holds the title, the release number, a description, what the nit may do, and one entry per layer: its kind, name, stored length, unpacked length (0 if it isn't packed) and SHA-256. Text is a 2-byte length and UTF-8. Lists start with their count, in 1 byte (2 for layers).

| Kind | Layer | Holds |
| --- | --- | --- |
| 4 | screen | a drawn app: memory, behavior, buttons, font |
| 5 | page | a page of a site: words, styles, layout, links |
| 6 | font | weight, fallback, WOFF2 file |
| 7 | photo | type, image file |

A layer is packed with raw deflate when that makes it smaller.

## Transposing

The transposer works from the top down and doesn't wait for the whole file.

1. It checks the cover's signature against the key it trusts. Nothing runs before that.
2. As each layer arrives, it checks the layer's fingerprint and starts using it. Order layers by when they're needed.
3. If any layer doesn't match, or anything follows the last one, the whole nit stops.

A nit with pages runs as a site. A nit with a screen and no pages runs as a drawn app.

## Permissions

| Can | Means |
| --- | --- |
| 1 open | link to an address, an email or a phone number |
| 2 download | offer a file |
| 3 time | run without being pressed |

Anything not listed is refused. An address ending in `/` covers everything under it, and any other address must match exactly. Outside addresses must be https. Emails (`mailto:`) and phone numbers (`tel:`) always have to match exactly.

## Changing a nit

`press/nit.mjs` opens a nit into plain values and writes it back. Layers you don't touch keep the exact same bytes.

```js
import { open, save, layer } from "./press/nit.mjs";
const site = await open("public/site.nit");     // { title, release, description, allow, layers }
layer(site, "/").title = "Something else";      // a page: { title, sizes, styles, top }
save("public/site.nit", site);                  // a draft, which won't run until it's pressed
```

- `top` is the page: `{ tag, style, to, note, photo, hide, in }`, with text as plain strings inside `in`. `to` is `["page", "/contact"]`, `["open", address]` or `["download", address]`. `photo` is the number of a photo layer, or `"self"` for a picture of the nit itself.
- `styles` can carry `hover`, `link hover` and `here` (a link to the page you're on).
- `sizes` is the math that fits the page to the window. `"$0"` means its first result. A new page can give plain rules instead, such as `{ title: { min: 44, vw: 6.4, max: 124 } }`, and use `"$title"`.
- Add a layer by adding `{ kind, name, data }` to `layers`. Add an address to `allow` before a page links to it.

Then `npm run press` fingerprints every layer and signs the cover.

## What version 1 doesn't do

- On the web, the transposer and the trusted key come from the same server as the nit. Someone who takes over that server can replace all of them. The signature protects against that only when the transposer is installed separately.
- The release number is recorded but not compared, so an old signed nit still runs.
- There is no way to retire a stolen key.
- There is no repair data. One wrong number and the nit is refused.
