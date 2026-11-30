# 02: Tracer bullet: one Beat to a captioned MP4

**What to build:** A minimal project (project settings file, one Script, one callout Component on the stage, one Beat with an `appear` Cue) goes all the way through: `etoki render <script>` writes a captioned MP4 and a VTT file. This creates the project loader, the display list (drawing primitives that Components return), the frame function (Seam A: project + Script + time → SVG, pure, works in Node and the browser), the caption band, the in-browser renderer (pinned Playwright Chromium + Mediabunny, fonts embedded once) and the CLI bundled with esbuild so it runs on plain Node 22.

**Blocked by:** 01

**Status:** resolved

- [x] Seam A: a test asserts that before the Cue the callout is hidden and after it (once the transition ends) it is visible, by querying the SVG for the element's Etoki id and state data attributes
- [x] Seam A: the caption band shows the current caption text at the bottom and the callout lays out above it
- [x] Seam B harness: a test runs the CLI on a tiny fixture project in headless Chromium and checks the MP4 exists with the expected duration and frame count (read back with Mediabunny) and the VTT matches the narration
- [x] Seam B: two renders of the same project are byte-identical
- [x] The CLI runs from its bundled form without TypeScript stripping
- [x] Rendering is faster than real time at 1920×1080, 30 fps

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
