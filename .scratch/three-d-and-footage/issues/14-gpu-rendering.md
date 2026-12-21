# 14: GPU rendering as an option

**What to build:** `output.renderer: gpu` and `--gpu` render on the graphics card. The default stays software. `timeline.json` records which was used and `render` warns that GPU files are not reproducible elsewhere.

**Blocked by:** 07

**Status:** resolved

- [x] The default gives the same bytes on a machine with and without a graphics card (verified by hiding the drivers from the browser on a machine that has a card: 2D video and a 3D Assembly are byte-identical; not verified on a second physical machine)
- [x] If no graphics card can be used, `--gpu` says so and stops; it never falls back silently
- [x] `timeline.json` records the renderer

## Comments

- Setting `output.renderer` (`software` default | `gpu`); `--gpu` on `render` and `snapshot` overrides it. `preview` is always software.
- Software is forced with `--disable-gpu --use-angle=swiftshader --enable-unsafe-swiftshader` (`src/render/renderer.ts`). Without `--disable-gpu` Chromium rasterised 2D canvas partly on the card and frames differed (PSNR 55 dB) from a machine without one, so passing only the SwiftShader flags was not enough. WebGL still runs in SwiftShader. These arguments gave the same MP4 as before the change on this machine.
- `--gpu` checks WebGL's unmasked renderer in the opened page (`session.graphics`); software names (SwiftShader, llvmpipe, softpipe, ...) or no WebGL raise `GraphicsError` (CLI prints it, exit 1, nothing written). `openRenderSession(..., { renderer, chromiumArgs })`: `chromiumArgs` replaces the arguments so tests can simulate a machine without a card.
- `timeline.json` has a top-level `renderer`; it is added when written, not part of `Timeline` (compile stays pure). A `--only vtt,timeline` run draws nothing, so it records the requested setting and is not verified.
