# EXIF Stripper

**Live site:** https://peterkuo.github.io/exif-stripper/ *(pending first GitHub Pages publish)* · **Directory:** https://peterkuo.github.io/webApps/

Inspect and losslessly remove GPS location, camera model, lens, timestamps, XMP, IPTC, comments, AI prompt text chunks, and hidden trailing data directly in your browser. Zero uploads, zero re-encoding, zero ads, and batch ZIP export — built for phones, tablets, and desktops.

## Features

- **100% local binary parsing:** Reads and strips metadata directly from raw `Uint8Array` bytes inside your browser. Photos are never uploaded and never re-encoded through `<canvas>`.
- **Sample photo ready out of the box:** Opens with a locally generated demo JPEG containing sample EXIF, GPS, XMP, ICC, IPTC, and comment segments so you can test inspection and stripping immediately.
- **Lossless format support:**
  - **JPEG:** Removes `APP1` (EXIF / XMP / Extended XMP), `APP2` (optionally keeps `ICC_PROFILE`), `APP3`–`APP13` (IPTC / Photoshop IRB), `APP15`, `COM`, and trailing bytes after the true `EOI` marker (handles progressive multi-scan JPEGs). Preserves `APP0` (JFIF) and `APP14` (Adobe color transform).
  - **PNG:** Removes `eXIf`, `tEXt`, `zTXt`, `iTXt` (including XMP and AI prompt metadata), `tIME`, `pHYs`, and optional `iCCP` while preserving image and APNG animation chunks (`IHDR`, `PLTE`, `IDAT`, `IEND`, `tRNS`, `acTL`, `fcTL`, `fdAT`, `sRGB`).
  - **WebP:** Removes `EXIF`, `XMP `, and optional `ICCP`, clears the matching `VP8X` header flags, and updates the RIFF size cleanly while preserving `VP8 `, `VP8L`, `ANIM`, `ANMF`, and `ALPH`.
- **Automatic clean re-verification:** Every cleaned file is immediately re-parsed to confirm `0` metadata tags remain (or only ICC if opted in).
- **Batch ZIP download:** Zero-dependency `STORE`-mode ZIP packager with neutral `1980-01-01` timestamps so exported archives do not leak local export time.
- **Safe queue controls:** Drag-and-drop, file picker, clipboard paste (`Ctrl+V` / `⌘V`), per-file download, and **Clear list** with 5-second Undo.

## Privacy and limits

- **GPS coordinates stay local:** Coordinates are displayed only as selectable plain text. No external map requests or third-party scripts leave your browser.
- **EXIF Orientation (2–8):** Stripping EXIF deletes rotation hints. If a photo has Orientation 2–8, the app displays a warning so you can check the angle before sharing.
- **HEIC / RAW:** Convert HEIC or RAW files to JPEG before stripping. The app does not silently re-encode unsupported files.
- **Preferences saved locally:** Only your language selection, ICC retention toggle, and filename suffix option (`-clean` vs original name) are stored in `localStorage`.

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/exif-stripper/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, file names, photo metadata, GPS coordinates, and actions. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy; use **? → Check for updates and install** to upgrade it. Uncleaned user photos prevent automatic mid-session reloads.

With the page focused, use `Ctrl+S`, `⌘S`, or **? → Download offline HTML** to save a self-contained copy. The saved HTML file stays on that version even when online.

- **iPhone / iPad:** Open in Safari → **Share** → **Add to Home Screen** → **Add**.
- **Android:** Open in Chrome → **⋮** → **Install** or **Add to Home screen**.

Supports 18 languages (Automatic uses the browser's primary language, falling back to English).

## Version history

Open Help (`?`) and expand **Version history** while online. Each older release opens in a new tab with isolated preferences or downloads as a standalone HTML file.

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root.

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Open [the preview](http://127.0.0.1:4173/). Pass a custom port as the last argument if needed. Publish via `node tools/publish.mjs` only after explicit release authorization (or via the single-line GH publisher workflow).

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md) · [Rights](docs/RIGHTS.md)
