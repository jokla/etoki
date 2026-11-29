# Spike: SVG frames to video in the browser

29 November 2026. Code: [spike/svg-video](../../spike/svg-video). Run with `npm run spike:svg-video`.

**Question:** can Etoki turn SVG frames into a video inside a headless browser, deterministically, with no FFmpeg, as [ADR 0002](../adr/0002-in-browser-svg-rendering.md) assumes?

**Answer: yes.**

| Check | Result (Playwright Chrome Headless Shell 159, Node 22, Ubuntu 26.04) |
| --- | --- |
| H.264 encoding via WebCodecs | Available; Mediabunny wrote an MP4 (VP9/WebM fallback not needed) |
| Speed | 120 frames at 1920×1080 in about 0.95 s (about 4× faster than real time at 30 fps); rasterising SVG dominates, encoding takes about 45 ms |
| Pixel determinism | All 120 frames identical across two runs (SHA-256 of canvas pixels) |
| File determinism | MP4 bytes identical across runs once the creation time is pinned (`output.setMetadataTags({ creationTime })`); otherwise the muxer stamps the current time |
| Fonts | A woff2 embedded as a data URI inside the SVG renders correctly (checked by comparing pixels with and without it) |
| Snapshot PNG | `canvas.toDataURL` of the settled frame works |

## How it works

Each frame is an SVG string → Blob URL → `<img>` with `img.decode()` → `drawImage` onto a canvas → Mediabunny `CanvasSource`. An SVG loaded as an image cannot fetch anything, so **every font and image must be embedded as a data URI**. Etoki's renderer should inline them once per render rather than per frame, if speed matters.

## Consequences for Etoki

- Determinism is guaranteed by **pinning the render browser** (the Playwright version in `package-lock.json`), not by matching pixels across browsers. Live viewing (Presentation, web player) can use any browser; only exported files must come from the pinned one.
- Cross-browser pixel comparison (Firefox, WebKit) was not run; the script supports it (`npm run spike:svg-video -- firefox webkit`) after `npx playwright install firefox webkit`. It is no longer a blocker given the point above.
- Ubuntu's `nodejs` package has no built-in TypeScript stripping, so scripts are bundled with esbuild before running.
- Not covered yet: audio tracks (needed for narration), MathJax SVG output inside an `<img>`, and very long videos (memory of `BufferTarget`; a streaming target may be needed).
