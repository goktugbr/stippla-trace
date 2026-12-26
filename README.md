# Stippla Trace

Tracing-paper sketching over plans, PDFs and photos, made for architects. Free and open source, with no account and no payment. Built for 64-bit Windows 10 and 11.

## What it does

- **Underlay:** open a PDF, an image or a picture from the clipboard and set its scale from one known length.
- **Layers of tracing paper:** paper colour and opacity, groups, lock, hide, multiply.
- **Pens:** technical pen, marker, pencil and highlighter, with pen pressure and smoothing.
- **Architecture tools:** walls, doors and windows that cut the wall, dimensions, angles, hatches, areas, room schedule, stencils.
- **Drawing aids:** ruler, set squares, compass, grid, snapping.
- **Export:** PDF to scale, PNG, DXF in real millimetres, room schedule as CSV.
- English, Turkish and German; light and dark.

Your files stay on your computer. Trace itself sends nothing over the network.

### Known limits

- Separate walls do not merge at T-junctions.
- In DXF, door and window openings do not cut the walls, and the underlay is left out.
- There is no arc tool yet.

## Install

You install Stippla Trace from **Stippla Studio**, the free app that holds all Stippla apps. Download Stippla Studio from [stippla.com](https://stippla.com) and choose Trace there.

## Build

You need Node.js 22, Rust and, on Windows, the Visual Studio C++ build tools.

```
npm ci
npx tauri build --bundles nsis
```

The installer is written to `src-tauri/target/release/bundle/nsis`. To work on the interface in a browser, run `npx vite`. `scripts/build.ps1` is the maintainers' own build script and expects the Stippla toolchain folder next to the repository.

## Test

```
npm test
npx vite                 # keep this running for the next three
node e2e/run.mjs
node e2e/aids.mjs
node e2e/small.mjs         # buttons stay on screen on small laptops
```

The `e2e` scripts use Google Chrome. Set `CHROME` to its path if it is not at `/usr/bin/google-chrome`.

## How the code is organised

| Path | Contents |
|---|---|
| `src/` | Interface and drawing engine (TypeScript, Canvas 2D) |
| `src-tauri/` | Desktop shell (Tauri 2) |
| `tests/`, `e2e/` | Unit tests, and tests that drive the interface |
| `scripts/` | Windows build and licence notices |

- Page coordinates are millimetres on paper. Real size = mm × page scale.
- The document is immutable (`store.ts`). Undo puts the previous document back.
- `explode()` in `prims.ts` is the single source for the screen, PDF and DXF. Start there when you add an element type.
- A `.stptrace` file is a zip with `doc.json` and `assets/`.
- Theme and language come from Stippla Studio's `theme.json` and `language.json` if present. A choice made in Trace wins.
- `src/tokens.css` and `src/home.css` are copies of the shared Stippla design files. Do not change them here.
- `STIPPLA_WINDOW="x,y,width,height"` sets the window position for tests and uses a separate data folder.

## Licence

GPL-3.0-or-later, see [LICENSE](LICENSE). The code, stencils and most icons are our own. A few icons are adapted from or close to Feather, Lucide and Tabler Icons, see [ICONS-NOTICE.txt](public/licences/ICONS-NOTICE.txt). Fonts and packages keep their own licences, listed in [public/licences/THIRD-PARTY.txt](public/licences/THIRD-PARTY.txt). Run `node scripts/licences.mjs` after changing a dependency.
